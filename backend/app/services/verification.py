"""One-time 6-digit email codes for signing up and resetting a password.

The 60-second resend wait and the 5-wrong-tries limit live in the database, so they
hold across restarts and workers. A code is stored as its sha256: a slow hash would
not help a 6-digit code, the expiry and the try limit are what protect it.
"""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..models import EmailVerificationCode

SIGNUP = "signup"
PASSWORD_RESET = "password_reset"
CODE_TTL_SECONDS = 10 * 60
MAX_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 60


def utcnow() -> datetime:
    # naive UTC: SQLite hands datetimes back without a zone, so compare like with like
    return datetime.now(timezone.utc).replace(tzinfo=None)


def generate_code() -> str:
    return f"{secrets.randbelow(10**6):06d}"  # a string, so a leading zero survives


def hash_code(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def _active(db: Session, email: str, purpose: str) -> EmailVerificationCode | None:
    return (
        db.query(EmailVerificationCode)
        .filter(EmailVerificationCode.email == email, EmailVerificationCode.purpose == purpose, EmailVerificationCode.used.is_(False))
        .order_by(EmailVerificationCode.created_at.desc(), EmailVerificationCode.id.desc())
        .first()
    )


def pending_signup(db: Session, email: str) -> EmailVerificationCode | None:
    return _active(db, email, SIGNUP)


def issue_code(db: Session, *, email: str, purpose: str, pending_password_hash: str | None = None,
               pending_name: str | None = None) -> str:
    """Replace any earlier code for this email and purpose with a new one, and return
    it to send. The caller commits before sending, so a sent code always exists."""
    now = utcnow()
    db.query(EmailVerificationCode).filter(EmailVerificationCode.expires_at < now - timedelta(days=1)).delete(synchronize_session=False)
    existing = _active(db, email, purpose)
    if existing is not None:
        waited = (now - existing.last_sent_at).total_seconds()
        if waited < RESEND_COOLDOWN_SECONDS:
            wait = max(1, int(RESEND_COOLDOWN_SECONDS - waited))
            raise HTTPException(429, f"Wait {wait} seconds before asking for another code", headers={"Retry-After": str(wait)})
    db.query(EmailVerificationCode).filter(EmailVerificationCode.email == email, EmailVerificationCode.purpose == purpose).delete(synchronize_session=False)
    code = generate_code()
    db.add(EmailVerificationCode(
        email=email, purpose=purpose, code_hash=hash_code(code), pending_password_hash=pending_password_hash,
        pending_name=pending_name, attempts=0, expires_at=now + timedelta(seconds=CODE_TTL_SECONDS),
        used=False, last_sent_at=now, created_at=now,
    ))
    db.flush()
    return code


def _checked(db: Session, email: str, purpose: str, code: str) -> EmailVerificationCode:
    """The live code if this one matches. A wrong try is committed before raising, so
    the try limit can't be undone by the request's rollback."""
    row = _active(db, email, purpose)
    if row is None:
        raise HTTPException(400, "That code isn't right. Ask for a new one.")
    if row.expires_at <= utcnow():
        db.delete(row)
        db.commit()
        raise HTTPException(400, "That code has expired. Ask for a new one.")
    if not hmac.compare_digest(hash_code(code), row.code_hash):
        row.attempts = (row.attempts or 0) + 1
        if row.attempts >= MAX_ATTEMPTS:
            db.delete(row)
            db.commit()
            raise HTTPException(429, "Too many wrong tries. Ask for a new code.")
        left = MAX_ATTEMPTS - row.attempts
        db.commit()
        raise HTTPException(400, f"That code isn't right. {left} {'try' if left == 1 else 'tries'} left.")
    return row


def consume_code(db: Session, *, email: str, purpose: str, code: str) -> EmailVerificationCode:
    row = _checked(db, email, purpose, code)
    row.used = True
    db.flush()
    return row


def check_code(db: Session, *, email: str, purpose: str, code: str) -> None:
    """Check a reset code without spending it: the new password is sent with it later."""
    _checked(db, email, purpose, code)


def clear_codes(db: Session, *, email: str) -> None:
    db.query(EmailVerificationCode).filter(EmailVerificationCode.email == email).delete(synchronize_session=False)
