"""Sending email through Resend's HTTP API, and signed unsubscribe links."""

import hashlib
import hmac
import html
import logging
from urllib.parse import urlencode

import httpx

from ..config import settings

log = logging.getLogger(__name__)
RESEND_URL = "https://api.resend.com/emails"


class EmailError(Exception):
    pass


def unsubscribe_token(email: str) -> str:
    """An HMAC of the address, so an unsubscribe link only works for its own address."""
    return hmac.new(settings.jwt_secret.encode(), email.strip().lower().encode(), hashlib.sha256).hexdigest()


def unsubscribe_url(email: str) -> str:
    query = urlencode({"email": email.strip().lower(), "token": unsubscribe_token(email)})
    return f"{settings.api_url.rstrip('/')}/api/unsubscribe?{query}"


def send(to: str, subject: str, html_body: str, text_body: str, sender: str | None = None, reply_to: str | None = None) -> None:
    sender = sender or settings.update_email_from
    if not settings.resend_api_key:
        raise EmailError("RESEND_API_KEY is not set")
    if not sender:
        raise EmailError("UPDATE_EMAIL_FROM is not set")
    payload = {"from": sender, "to": [to], "subject": subject, "html": html_body, "text": text_body}
    reply_to = settings.update_email_reply_to if reply_to is None else reply_to
    if reply_to:
        payload["reply_to"] = reply_to
    r = httpx.post(RESEND_URL, json=payload, headers={"Authorization": f"Bearer {settings.resend_api_key}"}, timeout=20)
    if r.status_code >= 300:
        raise EmailError(f"Resend answered {r.status_code}: {r.text[:200]}")


def send_update_email(to: str, name: str, subject: str, body: str) -> None:
    """A product update: the body as written, a greeting, and an unsubscribe link."""
    first = (name or "").split()[0] if (name or "").strip() else "there"
    unsub = unsubscribe_url(to)
    site = settings.app_url.rstrip("/")
    text_body = f"Hi {first},\n\n{body}\n\n---\nMagicreader: {site}\nTo unsubscribe from these emails, visit: {unsub}\n"
    html_body = (
        "<div style='font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:1.6;color:#1f2937'>"
        f"<pre style='font-family:inherit;font-size:15px;white-space:pre-wrap;margin:0'>Hi {html.escape(first)},\n\n{html.escape(body)}</pre>"
        "<hr style='border:none;border-top:1px solid #e5e7eb;margin:24px 0'/>"
        f"<p style='font-size:12px;color:#9ca3af;margin:0 0 6px'><a href='{html.escape(site)}' style='color:#9ca3af'>Magicreader</a></p>"
        f"<p style='font-size:12px;color:#9ca3af;margin:0'>To unsubscribe from these emails, <a href='{html.escape(unsub)}' style='color:#9ca3af'>click here</a>.</p>"
        "</div>"
    )
    send(to, subject, html_body, text_body)


def send_code_email(to: str, code: str, purpose: str) -> None:
    """A one-time code to finish signing up or to reset a password."""
    from .verification import CODE_TTL_SECONDS, SIGNUP

    if not settings.resend_api_key and settings.app_url.startswith(("http://localhost", "http://127.0.0.1")):
        log.warning("no RESEND_API_KEY: the %s code for %s is %s (only shown on a local server)", purpose, to, code)
        return
    minutes = CODE_TTL_SECONDS // 60
    if purpose == SIGNUP:
        subject, headline = f"{code} is your Magicreader code", "Confirm your email"
        line = "Enter this code to finish making your Magicreader account."
        ignore = "If you didn't ask for it, you can ignore this email."
    else:
        subject, headline = f"{code} is your Magicreader password reset code", "Reset your password"
        line = "Enter this code to choose a new password."
        ignore = "If you didn't ask to reset it, ignore this email: your password has not changed."
    text_body = f"{headline}\n\n{line}\n\n{code}\n\nIt expires in {minutes} minutes. {ignore}\n\nMagicreader\n"
    html_body = (
        "<div style='font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;max-width:440px;margin:0 auto;padding:32px 24px;color:#1f2937'>"
        "<p style='font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#1d3d8f;margin:0 0 18px'>Magicreader</p>"
        f"<h1 style='font-size:22px;margin:0 0 10px'>{html.escape(headline)}</h1>"
        f"<p style='font-size:15px;line-height:1.6;margin:0 0 22px'>{html.escape(line)}</p>"
        f"<p style='font-family:ui-monospace,Menlo,Consolas,monospace;font-size:32px;letter-spacing:.3em;font-weight:700;background:#f2f4fa;border-radius:10px;padding:16px 0;text-align:center;margin:0 0 22px'>{code}</p>"
        f"<p style='font-size:13px;line-height:1.6;color:#6b7280;margin:0'>It expires in {minutes} minutes. {html.escape(ignore)}</p>"
        "</div>"
    )
    send(to, subject, html_body, text_body, sender=settings.auth_email_from or settings.update_email_from, reply_to="")
