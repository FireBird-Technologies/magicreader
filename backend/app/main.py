import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from .config import settings
from .db import Base, add_missing_columns, engine
from .routers import auth, billing, books, shared, voices

logging.basicConfig(level=logging.INFO)

Base.metadata.create_all(bind=engine)
add_missing_columns()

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


# Generated images and videos (file names are random UUIDs)
Path(settings.media_dir, "images").mkdir(parents=True, exist_ok=True)
Path(settings.media_dir, "videos").mkdir(parents=True, exist_ok=True)
Path(settings.media_dir, "music").mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=settings.media_dir), name="media")


@app.get("/api/health")
def health():
    return {"ok": True}
