"""Public, read-only access to a book through its share link. No sign-in needed."""

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Book, Page, User
from .books import book_out, narration, timing_for

router = APIRouter(prefix="/api/shared", tags=["shared"])


def _shared_book(db: Session, token: str) -> Book:
    book = db.query(Book).filter(Book.share_token == token).one_or_none() if token else None
    if not book:
        raise HTTPException(404, "This link is no longer shared")
    return book


def _shared_page(db: Session, token: str, index: int) -> tuple[User, Page]:
    book = _shared_book(db, token)
    page = db.query(Page).filter(Page.book_id == book.id, Page.index == index).one_or_none()
    if not page:
        raise HTTPException(404, "Page not found")
    return db.get(User, book.user_id), page


@router.get("/{token}")
def shared_book(token: str, db: Session = Depends(get_db)):
    out = book_out(_shared_book(db, token), with_pages=True)
    out["id"] = token  # readers of a shared link never see the private book id
    return out


@router.get("/{token}/pages/{index}/audio")
async def shared_audio(token: str, index: int, db: Session = Depends(get_db)):
    owner, page = _shared_page(db, token, index)
    return FileResponse(await narration(db, owner, page, generate=False), media_type="audio/mpeg")


@router.get("/{token}/pages/{index}/audio/timing")
async def shared_timing(token: str, index: int, db: Session = Depends(get_db)):
    owner, page = _shared_page(db, token, index)
    return timing_for(await narration(db, owner, page, generate=False))
