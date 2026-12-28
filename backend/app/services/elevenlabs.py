"""Thin async client for the ElevenLabs REST API (voices, cloning, design, TTS)."""

import httpx

from ..config import settings

BASE = "https://api.elevenlabs.io"


class ElevenLabsError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def _headers() -> dict:
    if not settings.elevenlabs_api_key:
        raise ElevenLabsError(503, "ElevenLabs is not configured on the server")
    return {"xi-api-key": settings.elevenlabs_api_key}


def _raise(response: httpx.Response) -> None:
    if response.is_success:
        return
    try:
        detail = response.json().get("detail")
        if isinstance(detail, dict):
            detail = detail.get("message") or str(detail)
    except Exception:
        detail = response.text
    raise ElevenLabsError(response.status_code, str(detail or "ElevenLabs request failed"))


async def list_premade_voices() -> list[dict]:
    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.get(f"{BASE}/v1/voices", headers=_headers())
    _raise(r)
    voices = []
    for v in r.json().get("voices", []):
        # The account also holds every user's cloned voices: only expose premade ones here.
        if v.get("category") != "premade":
            continue
        labels = v.get("labels") or {}
        voices.append({
            "voice_id": v["voice_id"],
            "name": v.get("name", ""),
            "preview_url": v.get("preview_url"),
            "description": ", ".join(str(x) for x in labels.values() if x),
        })
    return voices


async def clone_voice(name: str, description: str, files: list[tuple[str, bytes, str]],
                      remove_background_noise: bool) -> str:
    data = {"name": name, "description": description,
            "remove_background_noise": "true" if remove_background_noise else "false"}
    multipart = [("files", (fname, content, ctype)) for fname, content, ctype in files]
    async with httpx.AsyncClient(timeout=120) as client:
        r = await client.post(f"{BASE}/v1/voices/add", headers=_headers(), data=data, files=multipart)
    _raise(r)
    return r.json()["voice_id"]


async def design_previews(description: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=120) as client:
        r = await client.post(
            f"{BASE}/v1/text-to-voice/design",
            headers=_headers(),
            json={"voice_description": description, "auto_generate_text": True},
        )
    _raise(r)
    return [
        {
            "generated_voice_id": p["generated_voice_id"],
            "audio_base_64": p["audio_base_64"],
            "media_type": p.get("media_type", "audio/mpeg"),
        }
        for p in r.json().get("previews", [])
    ]


async def save_designed_voice(name: str, description: str, generated_voice_id: str) -> str:
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.post(
            f"{BASE}/v1/text-to-voice",
            headers=_headers(),
            json={"voice_name": name, "voice_description": description,
                  "generated_voice_id": generated_voice_id},
        )
    _raise(r)
    return r.json()["voice_id"]


async def delete_voice(voice_id: str) -> None:
    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.delete(f"{BASE}/v1/voices/{voice_id}", headers=_headers())
    if r.status_code != 404:
        _raise(r)


async def text_to_speech(text: str, voice_id: str, voice_settings: dict) -> bytes:
    payload = {
        "text": text,
        "model_id": settings.elevenlabs_tts_model,
        "voice_settings": {
            "stability": float(voice_settings.get("stability", 0.5)),
            "similarity_boost": float(voice_settings.get("similarity_boost", 0.75)),
            "style": float(voice_settings.get("style", 0.0)),
            "use_speaker_boost": bool(voice_settings.get("use_speaker_boost", True)),
            "speed": float(voice_settings.get("speed", 1.0)),
        },
    }
    async with httpx.AsyncClient(timeout=120) as client:
        r = await client.post(
            f"{BASE}/v1/text-to-speech/{voice_id}",
            params={"output_format": "mp3_44100_128"},
            headers=_headers(),
            json=payload,
        )
    _raise(r)
    return r.content
