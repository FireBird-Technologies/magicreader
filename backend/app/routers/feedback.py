"""Feedback: the Feedback button in the top bar, and the rating asked for 4 minutes
after a book is made. Everything lands in the feedback table; scripts/feedback.py
lists it."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..auth import get_current_user, optional_user
from ..db import get_db
from ..models import Book, Feedback, User
from ..services import rate_limit

router = APIRouter(prefix="/api/feedback", tags=["feedback"])

RATING_DELAY = timedelta(minutes=4)  # after a book is ready
RATING_WINDOW = timedelta(days=7)  # an older book is not asked about
_messages = rate_limit.Limiter(rate_limit.Policy(10, 3600, 3600))  # 10 an hour from one address


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class MessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=5000)
    email: str = Field("", max_length=320)  # only asked of readers who aren't signed in
    page: str = Field("", max_length=300)


@router.post("")
def send_feedback(body: MessageIn, request: Request, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    key = f"user:{user.id}" if user else rate_limit.client_key(request)
    _messages.check(key)
    _messages.record_failure(key)  # every message counts toward the limit
    text = body.message.strip()
    if not text:
        raise HTTPException(422, "Write a few words first")
    db.add(Feedback(user_id=user.id if user else None, kind="message", message=text,
                    email=(user.email if user else body.email.strip().lower()), page=body.page))
    db.commit()
    return {"ok": True}


class RatingIn(BaseModel):
    book_id: int
    rating: int | None = Field(None, ge=1, le=5)  # empty when the reader closed the question
    message: str = Field("", max_length=5000)


@router.post("/rating")
def rate_book(body: RatingIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    book = db.get(Book, body.book_id)
    if not book or book.user_id != user.id:
        raise HTTPException(404, "Book not found")
    row = (db.query(Feedback)
           .filter(Feedback.user_id == user.id, Feedback.book_id == book.id, Feedback.kind.in_(["rating", "rating_skipped"]))
           .first())
    if row is None:
        row = Feedback(user_id=user.id, book_id=book.id, email=user.email)
        db.add(row)
    row.kind = "rating" if body.rating else "rating_skipped"
    row.rating = body.rating
    row.message = body.message.strip()
    row.created_at = _utcnow()
    db.commit()
    return {"ok": True}


@router.get("/due")
def rating_due(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The newest book of this reader's still waiting for its rating, and how many
    seconds until it should be asked for (0 means now)."""
    now = _utcnow()
    answered = db.query(Feedback.book_id).filter(Feedback.user_id == user.id, Feedback.book_id.isnot(None))
    book = (db.query(Book)
            .filter(Book.user_id == user.id, Book.status == "ready", Book.ready_at.isnot(None),
                    Book.ready_at >= now - RATING_WINDOW, Book.id.notin_(answered))
            .order_by(Book.ready_at.desc())
            .first())
    if not book:
        return {"book_id": None}
    due_in = max(0, int((book.ready_at + RATING_DELAY - now).total_seconds()))
    return {"book_id": book.id, "title": book.title, "cover_url": _cover(book), "due_in": due_in}


def _cover(book: Book) -> str | None:
    first = next((p for p in sorted(book.pages, key=lambda p: p.index) if p.image_url), None)
    return first.image_url if first else None
