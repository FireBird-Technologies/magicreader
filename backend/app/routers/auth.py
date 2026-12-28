from fastapi import APIRouter, Depends, HTTPException
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..auth import get_current_user, has_paid_plan, issue_token
from ..config import settings
from ..narrators import DEFAULT_VOICE_ID, house_name
from ..db import get_db
from ..models import User

router = APIRouter(prefix="/api", tags=["auth"])


class GoogleLogin(BaseModel):
    credential: str


def user_out(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "picture": user.picture,
        "is_pro": has_paid_plan(user),
        "testing": settings.testing,
        "survey_done": user.survey is not None,
        "voice": {
            "voice_id": user.voice_id or DEFAULT_VOICE_ID,
            "name": user.voice_name or house_name(user.voice_id or DEFAULT_VOICE_ID) or "Your narrator",
            "model": settings.elevenlabs_tts_model,
        },
        "limits": {
            "free_book_limit": settings.free_book_limit,
            "free_audio_pages": settings.free_audio_pages,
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

    user = db.query(User).filter(User.google_sub == info["sub"]).one_or_none()
    if not user:
        user = User(google_sub=info["sub"], email=info["email"])
        db.add(user)
    user.email = info["email"]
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
