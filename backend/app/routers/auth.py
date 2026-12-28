import logging
import re

from fastapi import APIRouter, Depends, HTTPException, Request
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user, has_paid_plan, issue_token
from ..config import settings
from ..narrators import DEFAULT_VOICE_ID, house_name
from ..db import get_db
from ..models import User
from ..services import email as mail
from ..services import rate_limit, verification
from ..services.password import hash_password, needs_rehash, validate_password, verify_dummy, verify_password

router = APIRouter(prefix="/api", tags=["auth"])
log = logging.getLogger(__name__)


class GoogleLogin(BaseModel):
    credential: str


def user_out(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "picture": user.picture,
        "auth_provider": user.auth_provider,
        "is_pro": has_paid_plan(user),
        "testing": settings.testing,
        "limits": {
            "free_book_limit": settings.free_book_limit,
            "free_pages": settings.free_pages,
            "max_pages": settings.max_pages,
            "plan_price": settings.plan_price,
            "plan_once": settings.stripe_mode != "subscription",
        },
        "survey_done": user.survey is not None,
        "voice": {
            "voice_id": user.voice_id or DEFAULT_VOICE_ID,
            "name": user.voice_name or house_name(user.voice_id or DEFAULT_VOICE_ID) or "Your narrator",
            "model": settings.elevenlabs_tts_model,
        },
    }


@router.post("/auth/google")
def google_login(body: GoogleLogin, db: Session = Depends(get_db)):
    if not settings.google_client_id:
        raise HTTPException(503, "Google sign-in is not configured")
    try:
        info = id_token.verify_oauth2_token(
            body.credential, google_requests.Request(), settings.google_client_id
        )
    except ValueError:
        raise HTTPException(401, "Invalid Google credential")
    if not info.get("email_verified"):
        raise HTTPException(401, "Google email is not verified")

    email = info["email"].strip().lower()
    user = db.query(User).filter(User.google_sub == info["sub"]).one_or_none()
    if not user:
        # one account per email: an email account is never taken over by a Google sign-in
        existing = db.query(User).filter(func.lower(User.email) == email).first()
        if existing is not None and existing.auth_provider == "email":
            raise HTTPException(409, "This email signs in with a password. Use Continue with email.")
        if existing is not None:
            existing.google_sub = info["sub"]  # Google gave the same person a new id
            user = existing
        else:
            user = User(google_sub=info["sub"], email=email, auth_provider="google")
            db.add(user)
    user.email = email
    user.name = info.get("name", "")
    user.picture = info.get("picture", "")
    db.commit()
    db.refresh(user)
    return {"token": issue_token(user), "user": user_out(user)}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return user_out(user)


class SurveyIn(BaseModel):
    found_us: str | None = Field(None, max_length=200)
    creating: str | None = Field(None, max_length=200)
    audience: str | None = Field(None, max_length=200)


@router.post("/me/survey")
def save_survey(body: SurveyIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """First-book survey. Answers arrive one at a time; each call merges into the last."""
    user.survey = {**(user.survey or {}), **body.model_dump(exclude_none=True)}
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- email and password
# Same rules as blog2video: one account per email, and an account keeps the way it
# was made (Google or email). Every error is a sentence the sign-in form can show.

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class _EmailBody(BaseModel):
    email: str = Field(min_length=3, max_length=320)

    @field_validator("email")
    @classmethod
    def _normalize(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL_RE.match(v):
            raise ValueError("Enter a valid email address")
        return v


class EmailLogin(_EmailBody):
    password: str = Field(min_length=1, max_length=512)


class RegisterStart(_EmailBody):
    password: str = Field(min_length=1, max_length=512)
    name: str | None = Field(None, max_length=200)


class EmailCode(_EmailBody):
    code: str = Field(pattern=r"^\d{6}$")


class ResetComplete(EmailCode):
    new_password: str = Field(min_length=1, max_length=512)


def _code_sent() -> dict:
    return {"status": "code_sent", "expires_in": verification.CODE_TTL_SECONDS, "resend_in": verification.RESEND_COOLDOWN_SECONDS}


def _by_email(db: Session, email: str) -> User | None:
    return db.query(User).filter(func.lower(User.email) == email).first()


def _taken(user: User) -> HTTPException:
    if user.auth_provider == "google":
        return HTTPException(409, "This email already has an account that signs in with Google. Use Continue with Google.")
    return HTTPException(409, "This email already has an account. Sign in instead.")


def _send_code(email: str, code: str, purpose: str) -> None:
    try:
        mail.send_code_email(email, code, purpose)
    except mail.EmailError as exc:
        log.error("could not send a %s code: %s", purpose, exc)
        raise HTTPException(502, "We couldn't send the email just now. Try again in a minute.")


def _signed_in(db: Session, user: User) -> dict:
    db.commit()
    db.refresh(user)
    return {"token": issue_token(user), "user": user_out(user)}


@router.post("/auth/email/register/start")
def email_register_start(body: RegisterStart, request: Request, db: Session = Depends(get_db)):
    """Email a code to prove the address is theirs. The account is made only once the
    code comes back, so an unfinished sign-up never holds an address."""
    ip = rate_limit.client_key(request)
    rate_limit.register.check(ip)
    existing = _by_email(db, body.email)
    if existing is not None:
        rate_limit.register.record_failure(ip)
        raise _taken(existing)
    validate_password(body.password)
    code = verification.issue_code(db, email=body.email, purpose=verification.SIGNUP,
                                   pending_password_hash=hash_password(body.password),
                                   pending_name=(body.name or "").strip() or body.email.split("@")[0])
    db.commit()
    _send_code(body.email, code, verification.SIGNUP)
    return _code_sent()


@router.post("/auth/email/register/verify")
def email_register_verify(body: EmailCode, request: Request, db: Session = Depends(get_db)):
    ip = rate_limit.client_key(request)
    rate_limit.verify.check(ip)
    row = verification.consume_code(db, email=body.email, purpose=verification.SIGNUP, code=body.code)
    existing = _by_email(db, body.email)
    if existing is not None:
        raise _taken(existing)
    user = User(email=body.email, name=row.pending_name or "", picture="", auth_provider="email",
                password_hash=row.pending_password_hash)
    db.add(user)
    db.delete(row)
    rate_limit.verify.clear(ip)
    return _signed_in(db, user)


@router.post("/auth/email/register/resend")
def email_register_resend(body: _EmailBody, db: Session = Depends(get_db)):
    """A new code for an unfinished sign-up, without asking for the password again."""
    key = rate_limit.email_key(body.email)
    rate_limit.resend.check(key)
    pending = verification.pending_signup(db, body.email)
    if pending is None:
        rate_limit.resend.record_failure(key)
        raise HTTPException(400, "Start again: that sign-up has expired.")
    code = verification.issue_code(db, email=body.email, purpose=verification.SIGNUP,
                                   pending_password_hash=pending.pending_password_hash, pending_name=pending.pending_name)
    db.commit()
    _send_code(body.email, code, verification.SIGNUP)
    return _code_sent()


@router.post("/auth/email/login")
def email_login(body: EmailLogin, request: Request, db: Session = Depends(get_db)):
    ip, key = rate_limit.client_key(request), rate_limit.email_key(body.email)
    rate_limit.login_ip.check(ip)
    rate_limit.login_email.check(key)
    user = _by_email(db, body.email)
    if user is not None and user.auth_provider == "google":
        verify_dummy()
        raise HTTPException(409, "This email signs in with Google. Use Continue with Google.")
    if user is None or not verify_password(body.password, user.password_hash):
        rate_limit.login_ip.record_failure(ip)
        rate_limit.login_email.record_failure(key)
        raise HTTPException(401, "Wrong email or password")
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    rate_limit.login_ip.clear(ip)
    rate_limit.login_email.clear(key)
    return _signed_in(db, user)


@router.post("/auth/password/forgot/start")
def forgot_password_start(body: _EmailBody, request: Request, db: Session = Depends(get_db)):
    """Email a reset code. The answer is the same whether or not the account exists."""
    ip, key = rate_limit.client_key(request), rate_limit.email_key(body.email)
    rate_limit.forgot_ip.check(ip)
    rate_limit.forgot_email.check(key)
    user = _by_email(db, body.email)
    if user is None or user.auth_provider != "email":
        rate_limit.forgot_ip.record_failure(ip)
        return _code_sent()
    code = verification.issue_code(db, email=body.email, purpose=verification.PASSWORD_RESET)
    db.commit()
    _send_code(body.email, code, verification.PASSWORD_RESET)
    return _code_sent()


@router.post("/auth/password/forgot/check")
def forgot_password_check(body: EmailCode, request: Request, db: Session = Depends(get_db)):
    """Check a reset code before asking for the new password (the code isn't spent)."""
    rate_limit.verify.check(rate_limit.client_key(request))
    verification.check_code(db, email=body.email, purpose=verification.PASSWORD_RESET, code=body.code)
    return {"status": "code_valid"}


@router.post("/auth/password/forgot/complete")
def forgot_password_complete(body: ResetComplete, request: Request, db: Session = Depends(get_db)):
    """Set the new password and sign in. Every other session of the account is signed out."""
    rate_limit.verify.check(rate_limit.client_key(request))
    validate_password(body.new_password)
    verification.consume_code(db, email=body.email, purpose=verification.PASSWORD_RESET, code=body.code)
    user = _by_email(db, body.email)
    if user is None or user.auth_provider != "email":
        raise HTTPException(400, "That code isn't right. Ask for a new one.")
    user.password_hash = hash_password(body.new_password)
    user.token_version = (user.token_version or 0) + 1
    verification.clear_codes(db, email=body.email)
    rate_limit.login_email.clear(rate_limit.email_key(body.email))
    return _signed_in(db, user)
