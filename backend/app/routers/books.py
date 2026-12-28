import hashlib
import json
import secrets
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session

from ..auth import get_current_user, has_paid_plan, require_pro
from ..config import settings
from ..db import get_db
from ..models import Book, Page, User
from ..services import elevenlabs as el
from ..services import exports
from ..services.illustrator import animate_page, illustrate_book, regenerate_page
from ..services.parser import SUPPORTED, paginate, parse_document
from ..narrators import DEFAULT_VOICE_ID

router = APIRouter(prefix="/api/books", tags=["books"])

AUDIO_DIR = Path(settings.media_dir) / "audio"


def page_out(p: Page) -> dict:
    return {
        "index": p.index,
        "chapter_index": p.chapter_index,
        "chapter_title": p.chapter_title,
        "text": p.text,
        "image_url": p.image_url,
        "image_status": p.image_status,
        "scene_prompt": p.scene_prompt,
        "video_url": p.video_url,
        "video_status": p.video_status,
    }


def book_out(book: Book, with_pages: bool) -> dict:
    pages = book.pages
    out = {
        "id": book.id,
        "title": book.title,
        "status": book.status,
        "palette": book.palette or [],
        "art_style": book.art_style,
        "theme": book.theme,
        "music_url": book.music_url,
        "music_status": book.music_status,
        "chapters": book.chapters or [],
        "page_count": len(pages),
        "illustrated": sum(1 for p in pages if p.image_status != "pending"),
        "cover_url": next((p.image_url for p in pages if p.image_url), None),
        "created_at": book.created_at.isoformat(),
    }
    if with_pages:
        out["pages"] = [page_out(p) for p in pages]
    return out


def owner_book_out(book: Book) -> dict:
    return {
        **book_out(book, with_pages=True),
        "share_token": book.share_token,
        "export_video": {
            "status": book.export_video_status,
            "url": book.export_video_url,
            "progress": book.export_video_progress,
        },
    }


def _own_book(db: Session, user: User, book_id: str) -> Book:
    book = db.get(Book, book_id)
    if not book or book.user_id != user.id:
        raise HTTPException(404, "Book not found")
    return book


@router.post("")
async def upload_book(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not has_paid_plan(user):
        owned = db.query(Book).filter(Book.user_id == user.id).count()
        if owned >= settings.free_book_limit:
            raise HTTPException(402, "Free plan limit reached. Upgrade to create more books.")

    if Path(file.filename or "").suffix.lower() not in SUPPORTED:
        raise HTTPException(400, "Upload a PDF, DOCX, TXT or Markdown file")
    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"Files up to {settings.max_upload_mb} MB")

    try:
        doc = parse_document(file.filename or "document.txt", data)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    drafts = paginate(doc, settings.words_per_page, settings.max_pages)

    book = Book(user_id=user.id, title=doc.title, chapters=[c.title for c in doc.chapters])
    book.pages = [
        Page(index=i, chapter_index=d.chapter_index, chapter_title=d.chapter_title, text=d.text)
        for i, d in enumerate(drafts)
    ]
    db.add(book)
    db.commit()
    db.refresh(book)

    # The book is readable right away; illustrations stream in behind it.
    background.add_task(illustrate_book, book.id)
    return book_out(book, with_pages=True)


@router.get("")
def list_books(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    books = db.query(Book).filter(Book.user_id == user.id).order_by(Book.created_at.desc()).all()
    return [book_out(b, with_pages=False) for b in books]


@router.get("/{book_id}")
def get_book(book_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return owner_book_out(_own_book(db, user, book_id))


@router.delete("/{book_id}")
def delete_book(book_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_own_book(db, user, book_id))
    db.commit()
    return {"ok": True}


def _own_page(db: Session, book: Book, index: int) -> Page:
    page = db.query(Page).filter(Page.book_id == book.id, Page.index == index).one_or_none()
    if not page:
        raise HTTPException(404, "Page not found")
    return page


@router.post("/{book_id}/pages/{index}/regenerate")
def regenerate(
    book_id: str,
    index: int,
    background: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = _own_page(db, _own_book(db, user, book_id), index)
    background.add_task(regenerate_page, page.id)
    return {"ok": True}


@router.post("/{book_id}/pages/{index}/animate")
def animate(
    book_id: str,
    index: int,
    background: BackgroundTasks,
    user: User = Depends(require_pro),
    db: Session = Depends(get_db),
):
    if not settings.elevenlabs_api_key:
        raise HTTPException(503, "ElevenLabs is not configured on the server")
    page = _own_page(db, _own_book(db, user, book_id), index)
    if page.image_status != "ready":
        raise HTTPException(409, "Wait for this page's illustration first")
    if page.video_status == "pending":
        return {"ok": True}
    page.video_status = "pending"
    db.commit()
    background.add_task(animate_page, page.id)
    return {"ok": True}


async def narration(db: Session, owner: User, page: Page, generate: bool = True) -> Path:
    """The page's narration in the owner's voice, cached by voice, settings and text,
    with word timings beside the mp3 as <key>.json. With generate=False only an
    existing narration is returned (shared links never spend the owner's credits)."""
    voice_id = owner.voice_id or DEFAULT_VOICE_ID
    voice_settings = owner.voice_settings or {}
    # Read the chapter title aloud on the first page of each chapter.
    text = page.text
    if page.index == 0 or page.chapter_index != _prev_chapter(db, page):
        text = f"{page.chapter_title}.\n\n{page.text}"

    key = hashlib.sha256(
        json.dumps([voice_id, settings.elevenlabs_tts_model, voice_settings, text], sort_keys=True).encode()
    ).hexdigest()
    path = AUDIO_DIR / f"{key}.mp3"
    if not path.exists():
        if not generate:
            raise HTTPException(404, "This page has not been narrated yet")
        try:
            audio, alignment = await el.text_to_speech_timed(text, voice_id, voice_settings)
        except el.ElevenLabsError as exc:
            raise HTTPException(exc.status if exc.status < 500 else 502, exc.detail)
        AUDIO_DIR.mkdir(parents=True, exist_ok=True)
        path.with_suffix(".json").write_text(json.dumps({"words": el.word_timings(text, alignment, page.text)}))
        path.write_bytes(audio)
    return path


def timing_for(path: Path) -> dict:
    timing = path.with_suffix(".json")
    return json.loads(timing.read_text()) if timing.exists() else {"words": None}


def _owned_page_for_audio(db: Session, user: User, book_id: str, index: int) -> Page:
    page = _own_page(db, _own_book(db, user, book_id), index)
    if not has_paid_plan(user) and index >= settings.free_audio_pages:
        raise HTTPException(402, f"The free plan narrates the first {settings.free_audio_pages} pages")
    return page


@router.get("/{book_id}/pages/{index}/audio")
async def page_audio(
    book_id: str, index: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    page = _owned_page_for_audio(db, user, book_id, index)
    return FileResponse(await narration(db, user, page), media_type="audio/mpeg")


@router.get("/{book_id}/pages/{index}/audio/timing")
async def page_audio_timing(
    book_id: str, index: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """When each word of the page is spoken, for the ink effect. words is null if unknown."""
    page = _owned_page_for_audio(db, user, book_id, index)
    return timing_for(await narration(db, user, page))


@router.get("/{book_id}/export/{fmt}")
async def export_file(book_id: str, fmt: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Download the book as an EPUB or PDF, built from its pages and illustrations."""
    book = _own_book(db, user, book_id)
    if fmt == "epub":
        data, mime = await exports.build_epub(book), "application/epub+zip"
    elif fmt == "pdf":
        data, mime = await exports.build_pdf(book), "application/pdf"
    else:
        raise HTTPException(404, "Export as epub or pdf; videos are made with POST /export/video")
    name = f"{exports.slug(book.title)}.{fmt}"
    return Response(data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.post("/{book_id}/export/video")
def export_video(
    book_id: str, background: BackgroundTasks, user: User = Depends(require_pro), db: Session = Depends(get_db)
):
    """Start making a narrated MP4 of the whole book (every page gets narrated)."""
    if not settings.elevenlabs_api_key:
        raise HTTPException(503, "ElevenLabs is not configured on the server")
    book = _own_book(db, user, book_id)
    if book.export_video_status != "pending":
        book.export_video_status, book.export_video_progress = "pending", 0
        db.commit()
        background.add_task(exports.export_video, book.id)
    return {"status": "pending"}


@router.post("/{book_id}/share")
def share_book(book_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Turn on the book's public read-only link (idempotent)."""
    book = _own_book(db, user, book_id)
    if not book.share_token:
        book.share_token = secrets.token_urlsafe(16)
        db.commit()
    return {"share_token": book.share_token}


@router.delete("/{book_id}/share")
def unshare_book(book_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Turn the link off; the old URL stops working."""
    book = _own_book(db, user, book_id)
    book.share_token = None
    db.commit()
    return {"share_token": None}


def _prev_chapter(db: Session, page: Page) -> int | None:
    prev = db.query(Page.chapter_index).filter(
        Page.book_id == page.book_id, Page.index == page.index - 1
    ).scalar()
    return prev
