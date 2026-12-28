import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


DEFAULT_VOICE_SETTINGS = {
    "stability": 0.5,
    "similarity_boost": 0.75,
    "style": 0.0,
    "speed": 1.0,
    "use_speaker_boost": True,
}


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    google_sub: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(320))
    name: Mapped[str] = mapped_column(String(200), default="")
    picture: Mapped[str] = mapped_column(String(500), default="")
    is_pro: Mapped[bool] = mapped_column(Boolean, default=False)
    stripe_customer_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    voice_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    voice_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # answers to the first-book survey: found_us, creating, audience
    survey: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    voice_settings: Mapped[dict] = mapped_column(JSON, default=lambda: dict(DEFAULT_VOICE_SETTINGS))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Book(Base):
    __tablename__ = "books"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(300))
    # illustrating -> ready | failed
    status: Mapped[str] = mapped_column(String(20), default="illustrating")
    art_style: Mapped[str] = mapped_column(Text, default="")
    recurring_elements: Mapped[str] = mapped_column(Text, default="")
    palette: Mapped[list] = mapped_column(JSON, default=list)
    chapters: Mapped[list] = mapped_column(JSON, default=list)
    theme: Mapped[str] = mapped_column(Text, default="")
    music_prompt: Mapped[str] = mapped_column(Text, default="")
    music_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # none | pending | ready | failed
    music_status: Mapped[str] = mapped_column(String(20), default="none")
    # the narrated MP4 export: none | pending | ready | failed
    export_video_status: Mapped[str] = mapped_column(String(20), default="none")
    export_video_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    export_video_progress: Mapped[int] = mapped_column(Integer, default=0)
    # set while the book has a public read-only link at /s/<share_token>
    share_token: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    pages: Mapped[list["Page"]] = relationship(
        back_populates="book", cascade="all, delete-orphan", order_by="Page.index"
    )


class Page(Base):
    __tablename__ = "pages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    book_id: Mapped[str] = mapped_column(ForeignKey("books.id"), index=True)
    index: Mapped[int] = mapped_column(Integer)
    chapter_index: Mapped[int] = mapped_column(Integer)
    chapter_title: Mapped[str] = mapped_column(String(300))
    text: Mapped[str] = mapped_column(Text)
    scene_prompt: Mapped[str] = mapped_column(Text, default="")
    image_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    # pending -> ready | failed | skipped (no image provider configured)
    image_status: Mapped[str] = mapped_column(String(20), default="pending")
    # ElevenLabs generation id of the image, reused as the video's start frame
    image_generation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    video_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    # none -> pending -> ready | failed
    video_status: Mapped[str] = mapped_column(String(20), default="none")

    book: Mapped[Book] = relationship(back_populates="pages")


class Voice(Base):
    """Voices a user created on the app's ElevenLabs account (cloned or designed)."""

    __tablename__ = "voices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    voice_id: Mapped[str] = mapped_column(String(64), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(20))  # cloned | designed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
