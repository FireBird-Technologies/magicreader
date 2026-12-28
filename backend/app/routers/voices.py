import json
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_pro
from ..config import settings
from ..db import get_db
from ..models import DEFAULT_VOICE_SETTINGS, User, Voice
from ..narrators import DEFAULT_VOICE_ID, HOUSE, HOUSE_IDS, house_name
from ..services import elevenlabs as el

router = APIRouter(prefix="/api/voices", tags=["voices"])

PREVIEW_TEXT = (
    "Once upon a time, in a quiet town by the sea, a curious reader opened a book "
    "and heard the story come alive."
)


def _http(exc: el.ElevenLabsError) -> HTTPException:
    return HTTPException(exc.status if exc.status < 500 else 502, exc.detail)


class VoiceSettings(BaseModel):
    stability: float = Field(0.5, ge=0, le=1)
    similarity_boost: float = Field(0.75, ge=0, le=1)
    style: float = Field(0.0, ge=0, le=1)
    speed: float = Field(1.0, ge=0.7, le=1.2)
    use_speaker_boost: bool = True


class SelectionIn(BaseModel):
    voice_id: str
    settings: VoiceSettings


class PreviewIn(BaseModel):
    voice_id: str
    settings: VoiceSettings
    text: str | None = None


class DesignIn(BaseModel):
    description: str = Field(min_length=20, max_length=1000)


class DesignSaveIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str
    generated_voice_id: str


def _allowed_voice_ids(db: Session, user: User, premade: list[dict]) -> set[str]:
    mine = {v.voice_id for v in db.query(Voice).filter(Voice.user_id == user.id)}
    return mine | HOUSE_IDS | {v["voice_id"] for v in premade}


_PORTRAITS = Path(__file__).resolve().parents[1] / "library_portraits.json"


def with_portraits(premade: list[dict]) -> list[dict]:
    """Library voices with the character portraits painted by scripts/make_library_portraits.py."""
    portraits = json.loads(_PORTRAITS.read_text(encoding="utf-8")) if _PORTRAITS.exists() else {}
    return [{**v, "portrait": portraits.get(v["voice_id"])} for v in premade]


def house_out() -> list[dict]:
    keys = ("voice_id", "slug", "name", "tagline", "preview_url", "portrait", "persona", "traits", "best_for")
    return [{k: n.get(k) for k in keys} for n in HOUSE]


@router.get("/narrators")
def narrators():
    """The house narrators with their portraits and personas. Public: the landing page shows them."""
    return house_out()


@router.get("")
async def list_voices(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        premade = await el.list_premade_voices()
    except el.ElevenLabsError as exc:
        raise _http(exc)
    mine = db.query(Voice).filter(Voice.user_id == user.id).order_by(Voice.created_at.desc()).all()
    return {
        "selected_voice_id": user.voice_id or DEFAULT_VOICE_ID,
        "tts_model": settings.elevenlabs_tts_model,
        # Eleven v4 only uses stability and similarity; the UI hides the other controls.
        "full_settings": el.tts_supports_full_settings(),
        "settings": {**DEFAULT_VOICE_SETTINGS, **(user.voice_settings or {})},
        "house": house_out(),
        "premade": with_portraits(premade),
        "mine": [{"voice_id": v.voice_id, "name": v.name, "kind": v.kind} for v in mine],
    }


@router.put("/selection")
async def save_selection(
    body: SelectionIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    try:
        premade = await el.list_premade_voices()
    except el.ElevenLabsError as exc:
        raise _http(exc)
    if body.voice_id not in _allowed_voice_ids(db, user, premade):
        raise HTTPException(404, "Voice not found")
    mine = db.query(Voice).filter(Voice.user_id == user.id, Voice.voice_id == body.voice_id).one_or_none()
    name = mine.name if mine else house_name(body.voice_id) or next((v["name"] for v in premade if v["voice_id"] == body.voice_id), None)
    user.voice_id = body.voice_id
    user.voice_name = name.split(" - ")[0] if name else None
    user.voice_settings = body.settings.model_dump()
    db.commit()
    return {"ok": True}


@router.post("/preview")
async def preview(body: PreviewIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        premade = await el.list_premade_voices()
        if body.voice_id not in _allowed_voice_ids(db, user, premade):
            raise HTTPException(404, "Voice not found")
        text = (body.text or PREVIEW_TEXT)[:300]
        audio = await el.text_to_speech(text, body.voice_id, body.settings.model_dump())
    except el.ElevenLabsError as exc:
        raise _http(exc)
    return Response(audio, media_type="audio/mpeg")


@router.post("/clone")
async def clone(
    name: str = Form(..., min_length=1, max_length=100),
    description: str = Form(""),
    remove_background_noise: bool = Form(True),
    consent: bool = Form(...),
    files: list[UploadFile] = File(...),
    user: User = Depends(require_pro),
    db: Session = Depends(get_db),
):
    if not consent:
        raise HTTPException(400, "Confirm you have the right to clone this voice")
    if not 1 <= len(files) <= 25:
        raise HTTPException(400, "Upload between 1 and 25 audio samples")
    samples = []
    for f in files:
        content = await f.read()
        if len(content) > 10 * 1024 * 1024:
            raise HTTPException(413, f"{f.filename} is over 10 MB")
        samples.append((f.filename or "sample.mp3", content, f.content_type or "audio/mpeg"))
    try:
        voice_id = await el.clone_voice(name, description, samples, remove_background_noise)
    except el.ElevenLabsError as exc:
        raise _http(exc)
    db.add(Voice(user_id=user.id, voice_id=voice_id, name=name, kind="cloned"))
    db.commit()
    return {"voice_id": voice_id, "name": name, "kind": "cloned"}


@router.post("/design")
async def design(body: DesignIn, user: User = Depends(require_pro)):
    try:
        previews = await el.design_previews(body.description)
    except el.ElevenLabsError as exc:
        raise _http(exc)
    return {
        "previews": [
            {
                "generated_voice_id": p["generated_voice_id"],
                "audio": f"data:{p['media_type']};base64,{p['audio_base_64']}",
            }
            for p in previews
        ]
    }


@router.post("/design/save")
async def design_save(body: DesignSaveIn, user: User = Depends(require_pro), db: Session = Depends(get_db)):
    try:
        voice_id = await el.save_designed_voice(body.name, body.description, body.generated_voice_id)
    except el.ElevenLabsError as exc:
        raise _http(exc)
    db.add(Voice(user_id=user.id, voice_id=voice_id, name=body.name, kind="designed"))
    db.commit()
    return {"voice_id": voice_id, "name": body.name, "kind": "designed"}


@router.delete("/{voice_id}")
async def delete(voice_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    voice = db.query(Voice).filter(Voice.user_id == user.id, Voice.voice_id == voice_id).one_or_none()
    if not voice:
        raise HTTPException(404, "Voice not found")
    try:
        await el.delete_voice(voice_id)
    except el.ElevenLabsError as exc:
        raise _http(exc)
    db.delete(voice)
    if user.voice_id == voice_id:
        user.voice_id = None
    db.commit()
    return {"ok": True}
