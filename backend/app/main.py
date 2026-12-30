import asyncio
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from .config import settings
from .db import Base, add_missing_columns, engine, migrate_book_ids, relax_not_null
from .routers import auth, billing, books, feedback, shared, unsubscribe, voices
from .services import parser, update_emails

logging.basicConfig(level=logging.INFO)

Base.metadata.create_all(bind=engine)
add_missing_columns()
migrate_book_ids()  # after the columns, so every old column is there to copy
relax_not_null()  # e.g. users.google_sub, which email accounts don't have

app = FastAPI(title="Illustrated Book Reader")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.app_url],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(books.router)
app.include_router(shared.router)
app.include_router(voices.router)
app.include_router(billing.router)
app.include_router(unsubscribe.router)
app.include_router(feedback.router)

_background: set[asyncio.Task] = set()


@app.on_event("startup")
async def warm_ocr() -> None:
    # OCR on this server: load its models in the background, so the first PDF upload does not wait
    # for them (with GLM-OCR they only load if the API ever fails)
    if settings.ocr_provider != "local":
        return
    task = asyncio.create_task(asyncio.to_thread(parser._ocr_engine))
    _background.add(task)
    task.add_done_callback(_background.discard)


@app.on_event("startup")
async def start_update_emails() -> None:
    # product update emails go out in daily batches (see app/services/update_emails.py)
    task = asyncio.create_task(update_emails.scheduler())
    _background.add(task)
    task.add_done_callback(_background.discard)


# Generated images and videos (file names are random UUIDs)
Path(settings.media_dir, "images").mkdir(parents=True, exist_ok=True)
Path(settings.media_dir, "videos").mkdir(parents=True, exist_ok=True)
Path(settings.media_dir, "music").mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=settings.media_dir), name="media")


@app.get("/api/health")
def health():
    return {"ok": True}
