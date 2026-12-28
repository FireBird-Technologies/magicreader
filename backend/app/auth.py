from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User


def issue_token(user: User) -> str:
    payload = {
        "sub": str(user.id),
        "exp": datetime.now(timezone.utc) + timedelta(days=settings.jwt_ttl_days),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise HTTPException(401, "Not signed in")
    try:
        payload = jwt.decode(header[7:], settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Session expired")
    user = db.get(User, int(payload["sub"]))
    if not user:
        raise HTTPException(401, "Unknown user")
    return user


def has_paid_plan(user: User) -> bool:
    """In TESTING mode every user is treated as paid."""
    return settings.testing or user.is_pro


def require_pro(user: User = Depends(get_current_user)) -> User:
    if not has_paid_plan(user):
        raise HTTPException(402, "This feature is part of the paid package")
    return user
