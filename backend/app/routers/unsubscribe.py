import hmac
import html

from fastapi import APIRouter, Depends, Query
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import User
from ..services.email import unsubscribe_token

router = APIRouter(prefix="/api", tags=["unsubscribe"])


@router.get("/unsubscribe", response_class=HTMLResponse)
def unsubscribe(email: str = Query(...), token: str = Query(...), db: Session = Depends(get_db)):
    """The link at the bottom of every update email."""
    if not hmac.compare_digest(unsubscribe_token(email), token):
        return HTMLResponse(_page("This link does not work", "The unsubscribe link is incomplete or was changed."), status_code=400)
    user = db.query(User).filter(User.email == email.strip().lower()).first()
    if user and not user.email_unsubscribed:
        user.email_unsubscribed = True
        db.commit()
    return HTMLResponse(_page("You are unsubscribed", "You won't get product update emails from Magicreader anymore."))


def _page(title: str, message: str) -> str:
    site = html.escape(settings.app_url)
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>{html.escape(title)} · Magicreader</title>
<style>
 body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#060c24;color:#f2ead7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif}}
 .card{{max-width:440px;margin:24px;padding:40px;border-radius:14px;background:#0c1a45;box-shadow:0 20px 60px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.08)}}
 .mark{{font-size:13px;letter-spacing:.16em;text-transform:uppercase;color:#f4c430}}
 h1{{margin:14px 0 10px;font-size:24px}} p{{margin:0 0 26px;color:#b8bfd6;line-height:1.6}}
 a{{display:inline-block;padding:11px 22px;border-radius:8px;background:#f4c430;color:#060c24;font-weight:600;text-decoration:none}}
</style></head>
<body><div class="card"><div class="mark">Magicreader</div><h1>{html.escape(title)}</h1><p>{html.escape(message)}</p><a href="{site}">Back to Magicreader</a></div></body></html>"""
