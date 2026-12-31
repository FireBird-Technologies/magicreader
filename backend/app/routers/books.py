import asyncio
import logging
import hashlib
import json
import secrets
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user, has_paid_plan, require_pro
from ..config import settings
from ..db import SessionLocal, get_db
from ..looks import BY_ID as LOOKS, PRESETS
from ..models import Book, Page, User, Voice
from ..services import llm
from ..services import elevenlabs as el
from ..services import exports
from ..services import illustrator
from ..services.illustrator import animate_page, illustrate_book, regenerate_page
from ..services.parser import SUPPORTED, paginate, parse_document

UPLOAD_PAGE_CAP = 25000  # a sanity limit for one upload; the setup step picks the pages
log = logging.getLogger(__name__)
from ..narrators import DEFAULT_VOICE_ID, HOUSE_IDS, house_name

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


def _own_book(db: Session, user: User, book_id: int) -> Book:
    book = db.get(Book, book_id)
    if not book or book.user_id != user.id:
        raise HTTPException(404, "Book not found")
    return book


# ---- reading the pictures in a PDF: the first few during the upload, the rest in the background

OCR_FIRST = 4  # pictures read before the upload returns: the book's first ones, so it opens right
OCR_REBUILD_EVERY = 12  # pictures read between rebuilds of the draft's pages, so new pages appear as they are read
_reading: dict[int, dict] = {}  # book id -> {"status", "done", "total", "notes"} while its pictures are read
_reading_tasks: dict[int, asyncio.Task] = {}


def _replace_draft_pages(book_id: int, doc) -> None:
    """The draft's pages again, from the document as read so far (only while it is still a draft)."""
    drafts = paginate(doc, settings.words_per_page, UPLOAD_PAGE_CAP)
    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if not book or book.status != "draft" or not drafts:
            return
        for page in list(book.pages):
            db.delete(page)
        db.flush()
        book.chapters = [c.title for c in doc.chapters]
        book.pages = [Page(index=i, chapter_index=d.chapter_index, chapter_title=d.chapter_title, text=d.text)
                      for i, d in enumerate(drafts)]
        db.commit()


async def _read_the_rest(book_id: int, filename: str, data: bytes, cache: dict) -> None:
    state = _reading[book_id]
    last = {"rebuilt_at": state["done"]}

    def progress(done: int, total: int) -> None:
        state.update(done=done, total=total)
        if done - last["rebuilt_at"] >= OCR_REBUILD_EVERY and done < total:
            last["rebuilt_at"] = done
            _replace_draft_pages(book_id, parse_document(filename, data, ocr_limit=0, ocr_cache=cache))

    try:
        doc = await asyncio.to_thread(parse_document, filename, data, None, cache, progress)
        await asyncio.to_thread(_replace_draft_pages, book_id, doc)
        state.update(status="done", done=state["total"], notes=doc.notes)
    except Exception:
        log.exception("reading the pictures of book %s failed", book_id)
        state["status"] = "failed"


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
            raise HTTPException(402, "The free plan makes one book. Get Magicreader Unlimited to make as many as you like.")

    if Path(file.filename or "").suffix.lower() not in SUPPORTED:
        raise HTTPException(400, "Upload a PDF, DOCX, TXT or Markdown file, or a call transcript (VTT, SRT)")
    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"Files up to {settings.max_upload_mb} MB")

    try:
        # in a thread, so other requests carry on; only the first pictures are read now, the rest after
        cache: dict = {}
        doc = await asyncio.to_thread(parse_document, file.filename or "document.txt", data, OCR_FIRST, cache)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    # every page is kept here; the setup step picks which ones become the book (up to max_pages)
    drafts = paginate(doc, settings.words_per_page, UPLOAD_PAGE_CAP)

    # a draft until the reader has picked its pages, look and narrator (POST /{id}/setup)
    book = Book(user_id=user.id, title=doc.title, chapters=[c.title for c in doc.chapters], status="draft")
    book.pages = [
        Page(index=i, chapter_index=d.chapter_index, chapter_title=d.chapter_title, text=d.text)
        for i, d in enumerate(drafts)
    ]
    db.add(book)
    db.commit()
    db.refresh(book)
    # PDF pages read with OCR, and any with nothing readable even then
    notes = {"max_pages": page_cap(user), **doc.notes}
    if doc.notes.get("pdf_pictures_waiting"):
        _reading[book.id] = {"status": "running", "done": doc.notes["pdf_pictures"] - doc.notes["pdf_pictures_waiting"],
                             "total": doc.notes["pdf_pictures"]}
        task = asyncio.create_task(_read_the_rest(book.id, file.filename or "document.pdf", data, cache))
        _reading_tasks[book.id] = task
        task.add_done_callback(lambda _: _reading_tasks.pop(book.id, None))
    # no pages here: a huge document would be megabytes; setup reads its outline instead
    return {**book_out(book, with_pages=False), "notes": notes}


def _renumber(book: Book, pages: list[Page]) -> None:
    """Number the remaining pages from 0, and drop chapters left with no pages."""
    old = list(book.chapters or [])
    chapters, remap = [], {}
    for i, p in enumerate(pages):
        if p.chapter_index not in remap:
            remap[p.chapter_index] = len(chapters)
            chapters.append(old[p.chapter_index] if p.chapter_index < len(old) else p.chapter_title)
        p.index, p.chapter_index = i, remap[p.chapter_index]
    book.chapters = chapters


def _suggest_look(db: Session, book: Book) -> dict:
    """The book's story bible, designed once from its text and kept on the book: the story, the
    fixed looks of its characters and places, a music prompt, and an art style and palette (which
    a preset chosen in setup replaces)."""
    if not book.theme:
        # the whole document, condensed, so the characters and story come from all of it
        document = llm.digest(llm.chapter_sections([(p.chapter_title, p.text) for p in book.pages]))
        try:
            style = llm.design_style(book.title, list(book.chapters or []), document)
        except Exception:
            style = llm.guess_style(book.title, list(book.chapters or []), document)
        book.story = style.get("story", "")
        book.theme = style.get("theme", "") or "Your book"
        book.art_style = style["art_style"]
        book.recurring_elements = style.get("recurring_elements", "")
        book.palette = style.get("palette", [])
        book.music_prompt = style.get("music_prompt", "")
        db.commit()
    return {"theme": book.theme, "art_style": book.art_style, "palette": book.palette}


# the story bible being designed in the background for a draft, by book id (see looks below)
_designs: dict[int, asyncio.Task] = {}


def _design_in_background(book_id: int) -> None:
    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if book:
            _suggest_look(db, book)


@router.get("/{book_id}/looks")
async def looks(book_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The illustration presets for a draft, at once. Reading the book for its story, characters
    and music starts here in the background, so it is ready by the time setup is finished."""
    book = _own_book(db, user, book_id)
    if not book.theme and book_id not in _designs:
        task = asyncio.create_task(asyncio.to_thread(_design_in_background, book_id))
        _designs[book_id] = task
        task.add_done_callback(lambda _: _designs.pop(book_id, None))
    return {"presets": PRESETS}


class PreviewIn(BaseModel):
    look: str  # a preset id
    page: int  # the index of the first page the reader is keeping


@router.post("/{book_id}/preview")
async def preview_first_page(book_id: int, body: PreviewIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Start painting the first page in a look the reader is looking at, so its picture is ready by
    the time setup is done. Returns at once; each look is painted at most once per page."""
    book = _own_book(db, user, book_id)
    if book.status != "draft" or body.look not in LOOKS:
        return {"started": False}
    page = next((p for p in book.pages if p.index == body.page), None)
    if page is None:
        return {"started": False}
    illustrator.start_preview(page.id, page.chapter_title, page.text, book.recurring_elements or "", LOOKS[body.look]["art_style"])
    return {"started": True}


class SetupIn(BaseModel):
    keep: list[int]
    look: str = "suggested"  # "suggested", a preset id, or "custom"
    custom_style: str | None = None
    voice_id: str | None = None
    summary: str = "none"  # "none", or a SUMMARIES level
    language: str | None = None  # a LANGUAGES name to translate into; None keeps the book's own language


# What a book can be translated into in setup: names the LLM and the narration both understand.
LANGUAGES = {
    "Arabic", "Chinese", "Dutch", "English", "French", "German", "Greek", "Hindi", "Indonesian", "Italian",
    "Japanese", "Korean", "Polish", "Portuguese", "Russian", "Spanish", "Swedish", "Turkish", "Ukrainian", "Urdu",
}


# How hard each summary level condenses: pages folded into one, and the share of their words kept.
SUMMARIES = {
    "light": (1, 0.6),   # every page stays a scene, each told more briefly
    "medium": (2, 0.35),  # about half as many pages
    "strong": (4, 0.2),  # about a quarter: just the story
}


def _groups(pages: list[Page], fold: int) -> list[list[Page]]:
    """Runs of up to `fold` pages, never crossing into the next chapter."""
    out: list[list[Page]] = []
    for p in pages:
        if out and out[-1][0].chapter_index == p.chapter_index and len(out[-1]) < fold:
            out[-1].append(p)
        else:
            out.append([p])
    return out


async def _retell_then_make(book_id: int, level: str | None, language: str | None) -> None:
    """Condense the kept pages (a SUMMARIES level) and/or translate them, then paint and narrate the result."""
    fold, share = SUMMARIES[level] if level else (1, 1.0)
    try:
        with SessionLocal() as db:
            book = db.get(Book, book_id)
            groups = _groups(list(book.pages), fold)
            gate = asyncio.Semaphore(8)

            async def one(group: list[Page]) -> str:
                text = "\n\n".join(p.text for p in group)
                async with gate:
                    if level:
                        target = max(40, round(len(text.split()) * share))
                        text = await asyncio.to_thread(llm.condense, text, target, group[0].chapter_title)
                    if language:
                        text = await asyncio.to_thread(llm.translate, text, language, group[0].chapter_title)
                return text

            async def title(t: str) -> str:
                async with gate:
                    return await asyncio.to_thread(llm.translate, t, language)

            retold = await asyncio.gather(*(one(g) for g in groups))
            for group, text in zip(groups, retold):
                group[0].text = text
                for extra in group[1:]:
                    db.delete(extra)
            db.flush()
            _renumber(book, [g[0] for g in groups])
            if language:
                # the chapter titles too, on the book and on each of its pages
                old = list(book.chapters or [])
                new = list(await asyncio.gather(*(title(t) for t in old)))
                book.chapters = new
                for p in book.pages:
                    if p.chapter_index < len(new):
                        p.chapter_title = new[p.chapter_index][:300]
            db.commit()
    except Exception:
        log.exception("could not retell %s (summary %s, language %s); making it from the pages as they were", book_id, level, language)
    task = asyncio.create_task(prenarrate(book_id))
    _prenarrations.add(task)
    task.add_done_callback(_prenarrations.discard)
    await illustrate_book(book_id)


@router.post("/{book_id}/setup")
async def setup_book(
    book_id: int, body: SetupIn, background: BackgroundTasks,
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    """Finish a draft: keep the chosen pages, set its look and narrator, then start painting."""
    book = _own_book(db, user, book_id)
    if book.status != "draft":
        raise HTTPException(409, "This book is already being made")
    keep = set(body.keep)
    pages = [p for p in book.pages if p.index in keep]
    if not pages:
        raise HTTPException(400, "Keep at least one page")
    if body.summary != "none" and body.summary not in SUMMARIES:
        raise HTTPException(400, "Unknown summary level")
    if body.summary != "none" and not has_paid_plan(user):
        raise HTTPException(402, "Summarizing is part of Magicreader Unlimited")
    if body.language is not None and body.language not in LANGUAGES:
        raise HTTPException(400, "Unknown language")
    final = len(_groups(pages, SUMMARIES[body.summary][0])) if body.summary in SUMMARIES else len(pages)
    cap = page_cap(user)
    if final > cap:
        if not has_paid_plan(user):
            raise HTTPException(402, f"Free books have up to {cap} pages. Keep {cap}, or get Magicreader Unlimited for up to {settings.max_pages}.")
        raise HTTPException(400, f"A book can have up to {cap} pages. Skip {final - cap} more, or summarize more strongly.")
    # pictures still being read: wait, so the pages kept are the final ones
    if (reading := _reading_tasks.get(book.id)) is not None:
        await reading
        db.expire(book)  # its pages were replaced: load them again

    # the story bible: wait for the one started in the background, or design it now
    if (design := _designs.get(book.id)) is not None:
        try:
            await design
        except Exception:
            log.exception("story design failed for %s; trying again", book.id)
        db.refresh(book)
    await asyncio.to_thread(_suggest_look, db, book)

    # drop skipped pages, then number what is left (and its chapters) from the start
    for p in book.pages:
        if p.index not in keep:
            db.delete(p)
    db.flush()
    _renumber(book, pages)

    if body.look == "custom" and (body.custom_style or "").strip():
        book.art_style = body.custom_style.strip()[:400]
    elif body.look in LOOKS:
        book.art_style, book.palette = LOOKS[body.look]["art_style"], LOOKS[body.look]["palette"]

    if body.voice_id:
        mine = db.query(Voice).filter(Voice.user_id == user.id, Voice.voice_id == body.voice_id).one_or_none()
        if body.voice_id not in HOUSE_IDS and not mine and body.voice_id != user.voice_id:
            raise HTTPException(404, "Voice not found")
        if body.voice_id != user.voice_id:
            user.voice_id = body.voice_id
            user.voice_name = mine.name if mine else house_name(body.voice_id)

    book.status = "illustrating"
    db.commit()
    db.refresh(book)
    if body.summary in SUMMARIES or body.language:
        background.add_task(_retell_then_make, book.id, body.summary if body.summary in SUMMARIES else None, body.language)
        return owner_book_out(book)
    # the first narration starts now, alongside the painting (not queued behind it)
    task = asyncio.create_task(prenarrate(book.id))
    _prenarrations.add(task)
    task.add_done_callback(_prenarrations.discard)
    background.add_task(illustrate_book, book.id)
    return owner_book_out(book)


@router.get("")
def list_books(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    books = db.query(Book).filter(Book.user_id == user.id).order_by(Book.created_at.desc()).all()
    return [book_out(b, with_pages=False) for b in books]


SNIPPET = 140


@router.get("/{book_id}/outline")
def book_outline(book_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Just enough of every page to choose from, for documents of any size:
    pages is a list of [word count, chapter index, opening words]."""
    book = _own_book(db, user, book_id)
    rows = db.query(Page.index, Page.chapter_index, Page.text).filter(Page.book_id == book.id).order_by(Page.index).all()
    return {
        "id": book.id,
        "title": book.title,
        "status": book.status,
        "chapters": book.chapters or [],
        "pages": [[len(t.split()), c, t[:SNIPPET]] for _, c, t in rows],
        # the pictures in a PDF being read in the background: setup shows the progress and the pages as they come
        "ocr": _reading.get(book.id),
    }


@router.get("/{book_id}/search")
def search_pages(book_id: int, q: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Pages whose text contains q, with the words around the first match (at most 100)."""
    book = _own_book(db, user, book_id)
    needle = q.strip().lower()
    if len(needle) < 2:
        return {"total": 0, "hits": []}
    rows = db.query(Page.index, Page.text).filter(Page.book_id == book.id).order_by(Page.index).all()
    hits = []
    for i, text in rows:
        at = text.lower().find(needle)
        if at < 0:
            continue
        hits.append((i, at, text))
    out = []
    for i, at, text in hits[:100]:
        start = max(0, at - 60)
        out.append({"index": i, "before": ("..." if start else "") + text[start:at], "match": text[at:at + len(needle)], "after": text[at + len(needle):at + len(needle) + 80]})
    return {"total": len(hits), "hits": out}


@router.get("/{book_id}")
def get_book(book_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return owner_book_out(_own_book(db, user, book_id))


@router.delete("/{book_id}")
def delete_book(book_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_own_book(db, user, book_id))
    db.commit()
    return {"ok": True}


@router.delete("/{book_id}/pages/{index}")
def delete_page(book_id: int, index: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Take one page (scene) out of a book; the pages after it move up."""
    book = _own_book(db, user, book_id)
    if len(book.pages) <= 1:
        raise HTTPException(400, "A book needs at least one page. Delete the book instead.")
    page = _own_page(db, book, index)
    rest = [p for p in book.pages if p.id != page.id]
    db.delete(page)
    db.flush()
    _renumber(book, rest)
    db.commit()
    db.refresh(book)
    return owner_book_out(book)


def _own_page(db: Session, book: Book, index: int) -> Page:
    page = db.query(Page).filter(Page.book_id == book.id, Page.index == index).one_or_none()
    if not page:
        raise HTTPException(404, "Page not found")
    return page


@router.post("/{book_id}/pages/{index}/regenerate")
def regenerate(
    book_id: int,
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
    book_id: int,
    index: int,
    background: BackgroundTasks,
    user: User = Depends(get_current_user),  # living pages are on every plan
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
        # one narration per page at a time: a second request waits for the first
        task = _narrating.get(key)
        if task is None:
            task = asyncio.create_task(_synthesize(text, page.text, voice_id, voice_settings, path))
            _narrating[key] = task
            task.add_done_callback(lambda _: _narrating.pop(key, None))
        try:
            await asyncio.shield(task)
        except el.ElevenLabsError as exc:
            raise HTTPException(exc.status if exc.status < 500 else 502, exc.detail)
    return path


_narrating: dict[str, asyncio.Task] = {}


async def _synthesize(text: str, page_text: str, voice_id: str, voice_settings: dict, path: Path) -> None:
    audio, alignment = await el.text_to_speech_timed(text, voice_id, voice_settings)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    path.with_suffix(".json").write_text(json.dumps({"words": el.word_timings(text, alignment, page_text)}))
    # the mp3 appearing marks the narration done, so it is moved into place whole
    tmp = path.with_suffix(".part")
    tmp.write_bytes(audio)
    tmp.replace(path)


PRENARRATE_PAGES = 2
_prenarrations: set[asyncio.Task] = set()


async def prenarrate(book_id: int) -> None:
    """Narrate the first pages of a new book straight away, so Listen plays at once."""
    if not settings.elevenlabs_api_key:
        return
    with SessionLocal() as db:
        book = db.get(Book, book_id)
        owner = book and db.get(User, book.user_id)
        if not book or not owner:
            return
        for page in book.pages[:PRENARRATE_PAGES]:
            try:
                await narration(db, owner, page)
            except Exception as exc:  # the reader narrates it on demand instead
                log.warning("could not narrate page %s of %s ahead: %s", page.index, book_id, exc)
                return


def timing_for(path: Path) -> dict:
    timing = path.with_suffix(".json")
    return json.loads(timing.read_text()) if timing.exists() else {"words": None}


def page_cap(user: User) -> int:
    return settings.max_pages if has_paid_plan(user) else settings.free_pages


def _owned_page_for_audio(db: Session, user: User, book_id: int, index: int) -> Page:
    return _own_page(db, _own_book(db, user, book_id), index)


async def _owner_narration(db: Session, user: User, page: Page) -> Path:
    """Every page of a free book is narrated, and every page for members. Past that
    (a membership that ended on a long book) only pages already narrated play."""
    if has_paid_plan(user) or page.index < settings.free_pages:
        return await narration(db, user, page)
    try:
        return await narration(db, user, page, generate=False)
    except HTTPException:
        raise HTTPException(402, "Narrating more pages is part of Magicreader Unlimited")


@router.get("/{book_id}/pages/{index}/audio")
async def page_audio(
    book_id: int, index: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    page = _owned_page_for_audio(db, user, book_id, index)
    return FileResponse(await _owner_narration(db, user, page), media_type="audio/mpeg")


@router.get("/{book_id}/pages/{index}/audio/timing")
async def page_audio_timing(
    book_id: int, index: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    """When each word of the page is spoken, for the ink effect. words is null if unknown."""
    page = _owned_page_for_audio(db, user, book_id, index)
    return timing_for(await _owner_narration(db, user, page))


@router.get("/{book_id}/export/{fmt}")
async def export_file(
    book_id: int, fmt: str, pages: str | None = None,
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    """Download the book as an EPUB or PDF. `pages` (e.g. "0,1,4") picks which pages to include."""
    book = _own_book(db, user, book_id)
    only = _page_set(pages)
    if fmt == "epub":
        data, mime = await exports.build_epub(book, only), "application/epub+zip"
    elif fmt == "pdf":
        data, mime = await exports.build_pdf(book, only), "application/pdf"
    else:
        raise HTTPException(404, "Export as epub or pdf; videos are made with POST /export/video")
    name = f"{exports.slug(book.title)}.{fmt}"
    return Response(data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{name}"'})


def _page_set(pages: str | list[int] | None) -> set[int] | None:
    if pages is None or pages == "":
        return None
    try:
        only = {int(x) for x in (pages.split(",") if isinstance(pages, str) else pages)}
    except ValueError:
        raise HTTPException(400, "pages must be page numbers, e.g. 0,1,4")
    if not only:
        raise HTTPException(400, "Pick at least one page")
    return only


class VideoExportIn(BaseModel):
    pages: list[int] | None = None


@router.post("/{book_id}/export/video")
def export_video(
    book_id: int, background: BackgroundTasks, body: VideoExportIn | None = None,
    user: User = Depends(require_pro), db: Session = Depends(get_db),
):
    """Start making a narrated MP4 of the whole book (every page gets narrated)."""
    if not settings.elevenlabs_api_key:
        raise HTTPException(503, "ElevenLabs is not configured on the server")
    book = _own_book(db, user, book_id)
    if book.export_video_status != "pending":
        book.export_video_status, book.export_video_progress = "pending", 0
        db.commit()
        background.add_task(exports.export_video, book.id, _page_set(body.pages if body else None))
    return {"status": "pending"}


@router.post("/{book_id}/share")
def share_book(book_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Turn on the book's public read-only link (idempotent)."""
    book = _own_book(db, user, book_id)
    if not book.share_token:
        book.share_token = secrets.token_urlsafe(16)
        db.commit()
    return {"share_token": book.share_token}


@router.delete("/{book_id}/share")
def unshare_book(book_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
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
