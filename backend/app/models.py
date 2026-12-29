from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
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
    # Google's id for the user; empty for an email account
    google_sub: Mapped[str | None] = mapped_column(String(64), unique=True, index=True, nullable=True)
    # how the account signs in, for life: "google" or "email" (one account per email)
    auth_provider: Mapped[str] = mapped_column(String(10), default="google")
    # Argon2id hash, email accounts only
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # raised on a password reset; sessions made before it stop working
    token_version: Mapped[int] = mapped_column(Integer, default=0)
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
    # product update emails (see UpdateEmail); set by the unsubscribe link in every email
    email_unsubscribed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Book(Base):
    __tablename__ = "books"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(300))
    # illustrating -> ready | failed
    status: Mapped[str] = mapped_column(String(20), default="illustrating")
    art_style: Mapped[str] = mapped_column(Text, default="")
    recurring_elements: Mapped[str] = mapped_column(Text, default="")
    # the story bible's synopsis, read from the whole document; every scene is written with it
    story: Mapped[str] = mapped_column(Text, default="")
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
    # when every page was painted (naive UTC): the rating question comes 4 minutes later
    ready_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    pages: Mapped[list["Page"]] = relationship(
        back_populates="book", cascade="all, delete-orphan", order_by="Page.index"
    )


class Page(Base):
    __tablename__ = "pages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id"), index=True)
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


class UpdateEmail(Base):
    """A product update sent to users in daily batches. Add a row to send one:
    the scheduler (app/services/update_emails.py) picks it up at send_hour (UTC)."""

    __tablename__ = "update_emails"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    subject: Mapped[str] = mapped_column(String(500))
    body: Mapped[str] = mapped_column(Text)
    # "all" | "free" | "paid"
    user_filter: Mapped[str] = mapped_column(String(20), default="all")
    batch_size: Mapped[int] = mapped_column(Integer, default=50)
    # UTC hour (0-23) to send each day's batch; -1 uses UPDATE_EMAIL_SEND_HOUR
    send_hour: Mapped[int] = mapped_column(Integer, default=-1)
    total_users: Mapped[int] = mapped_column(Integer, default=0)
    sent_count: Mapped[int] = mapped_column(Integer, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, default=0)
    # "scheduled" | "running" | "completed"
    status: Mapped[str] = mapped_column(String(20), default="scheduled")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


class UpdateEmailSend(Base):
    """One user's copy of an update email, so nobody gets the same one twice."""

    __tablename__ = "update_email_sends"
    __table_args__ = (UniqueConstraint("update_email_id", "user_id", name="uq_update_email_sends_email_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    update_email_id: Mapped[int] = mapped_column(ForeignKey("update_emails.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # "sent" | "failed"
    status: Mapped[str] = mapped_column(String(10), default="sent")
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class EmailVerificationCode(Base):
    """A one-time code emailed to finish a sign-up or reset a password.

    A sign-up waits here, with its password already hashed, until the code comes back:
    an account in users is always a confirmed one, and an unfinished sign-up never
    holds an email. Not linked to users, since for a sign-up there is no user yet."""

    __tablename__ = "email_verification_codes"
    __table_args__ = (Index("ix_email_verification_codes_email_purpose", "email", "purpose"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(320), index=True)
    # "signup" | "password_reset": a code only works for what it was sent for
    purpose: Mapped[str] = mapped_column(String(20))
    code_hash: Mapped[str] = mapped_column(String(64))  # sha256 of the 6 digits
    pending_password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pending_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    used: Mapped[bool] = mapped_column(Boolean, default=False)
    # naive UTC (see services/verification.py)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    last_sent_at: Mapped[datetime] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime)


class Feedback(Base):
    """What readers tell us: a message from the Feedback button, or a book's rating."""

    __tablename__ = "feedback"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # empty for a reader who wasn't signed in
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    book_id: Mapped[int | None] = mapped_column(ForeignKey("books.id", ondelete="SET NULL"), nullable=True, index=True)
    # "message" | "rating" | "rating_skipped" (the reader closed the rating question)
    kind: Mapped[str] = mapped_column(String(20), default="message")
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1 to 5
    message: Mapped[str] = mapped_column(Text, default="")
    email: Mapped[str] = mapped_column(String(320), default="")
    page: Mapped[str] = mapped_column(String(300), default="")  # where in the app it was sent from
    # naive UTC
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None))
