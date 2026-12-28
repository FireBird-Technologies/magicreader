"""Product update emails, sent in daily batches.

To send one, add a row to update_emails (or run scripts/new_update_email.py). Once an hour
the scheduler checks each scheduled or running email; at its send hour (UTC) it sends one
batch of batch_size to users in its audience who have not had it yet, and who have not
unsubscribed. Every copy is recorded in update_email_sends, so nobody gets it twice, even
across restarts. When everyone in the audience has it, the email is marked completed.
"""

import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy import select

from ..config import settings
from ..db import SessionLocal
from ..models import UpdateEmail, UpdateEmailSend, User
from . import email as mail

log = logging.getLogger(__name__)
PAUSE = 0.25  # seconds between emails: Resend allows a few a second


def _now() -> datetime:
    return datetime.now(timezone.utc)


def audience(db, user_filter: str):
    q = db.query(User).filter(User.email.isnot(None), User.email != "", User.email_unsubscribed.is_(False))
    if user_filter == "free":
        q = q.filter(User.is_pro.is_(False))
    elif user_filter == "paid":
        q = q.filter(User.is_pro.is_(True))
    return q


async def run_batch(email_id: int) -> None:
    """Send one batch of this update email."""
    with SessionLocal() as db:
        update = db.get(UpdateEmail, email_id)
        if not update or update.status not in ("scheduled", "running"):
            return
        already = select(UpdateEmailSend.user_id).where(UpdateEmailSend.update_email_id == email_id).scalar_subquery()
        users = (
            audience(db, update.user_filter).filter(User.id.notin_(already))
            .order_by(User.created_at.asc()).limit(update.batch_size).all()
        )
        if update.status == "scheduled":
            update.total_users = audience(db, update.user_filter).count()
            update.status = "running"
            db.commit()
        if not users:
            update.status = "completed"
            db.commit()
            log.info("update email %s completed: everyone in its audience has it", email_id)
            return

        log.info("update email %s: sending a batch of %s", email_id, len(users))
        for i, user in enumerate(users):
            status = "sent"
            try:
                await asyncio.to_thread(mail.send_update_email, user.email, user.name or "", update.subject, update.body)
                update.sent_count += 1
            except Exception as exc:
                status = "failed"
                update.failed_count += 1
                log.warning("update email %s to user %s failed: %s", email_id, user.id, exc)
            db.add(UpdateEmailSend(update_email_id=email_id, user_id=user.id, status=status, sent_at=_now()))
            db.commit()
            if i + 1 < len(users):
                await asyncio.sleep(PAUSE)

        sent = db.query(UpdateEmailSend).filter(UpdateEmailSend.update_email_id == email_id).count()
        if sent >= audience(db, update.user_filter).count():
            update.status = "completed"
            db.commit()
            log.info("update email %s completed after this batch", email_id)


def _ran_today(email_id: int, today) -> bool:
    midnight = datetime(today.year, today.month, today.day, tzinfo=timezone.utc)
    with SessionLocal() as db:
        return db.query(UpdateEmailSend).filter(UpdateEmailSend.update_email_id == email_id, UpdateEmailSend.sent_at >= midnight).first() is not None


async def scheduler() -> None:
    """Hourly: at each active email's send hour, send its batch for the day (once a day)."""
    if not settings.resend_api_key:
        log.info("update emails are off: RESEND_API_KEY is not set")
        return
    last_run: dict[int, object] = {}
    while True:
        try:
            now = _now()
            with SessionLocal() as db:
                active = [
                    (e.id, e.send_hour if e.send_hour >= 0 else settings.update_email_send_hour)
                    for e in db.query(UpdateEmail).filter(UpdateEmail.status.in_(["scheduled", "running"])).order_by(UpdateEmail.created_at).all()
                ]
            for email_id, hour in active:
                if now.hour != hour or last_run.get(email_id) == now.date():
                    continue
                last_run[email_id] = now.date()
                if not _ran_today(email_id, now.date()):  # survives restarts
                    await run_batch(email_id)
        except Exception:
            log.exception("update email check failed")
        await asyncio.sleep(3600)
