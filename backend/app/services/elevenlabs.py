"""Thin async client for the ElevenLabs REST API (voices, cloning, design, TTS,
and the Image & Video "flows" API)."""

import asyncio
import logging
import base64
import re

import httpx

from ..config import settings

BASE = "https://api.elevenlabs.io"


log = logging.getLogger(__name__)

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


async def design_previews(description: str, text: str | None = None) -> list[dict]:
    async with httpx.AsyncClient(timeout=120) as client:
        r = await client.post(
            f"{BASE}/v1/text-to-voice/design",
            headers=_headers(),
            json={
                "voice_description": description,
                "model_id": settings.elevenlabs_voice_design_model,
                # a fixed sample text (100-1000 chars) or one written by ElevenLabs
                **({"text": text} if text else {"auto_generate_text": True}),
            },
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


def tts_supports_full_settings(model_id: str | None = None) -> bool:
    """Eleven v4 only takes stability and similarity (no style, speed or speaker boost)."""
    return not (model_id or settings.elevenlabs_tts_model).startswith("eleven_v4")


def _voice_settings(voice_settings: dict) -> dict:
    vs = {
        "stability": float(voice_settings.get("stability", 0.5)),
        "similarity_boost": float(voice_settings.get("similarity_boost", 0.75)),
    }
    if tts_supports_full_settings():
        vs["style"] = float(voice_settings.get("style", 0.0))
        vs["use_speaker_boost"] = bool(voice_settings.get("use_speaker_boost", True))
        vs["speed"] = float(voice_settings.get("speed", 1.0))
    return vs


async def text_to_speech(text: str, voice_id: str, voice_settings: dict) -> bytes:
    payload = {"text": text, "model_id": settings.elevenlabs_tts_model, "voice_settings": _voice_settings(voice_settings)}
    async with httpx.AsyncClient(timeout=120) as client:
        r = await client.post(
            f"{BASE}/v1/text-to-speech/{voice_id}",
            params={"output_format": "mp3_44100_128"},
            headers=_headers(),
            json=payload,
        )
    _raise(r)
    return r.content


async def text_to_speech_timed(text: str, voice_id: str, voice_settings: dict) -> tuple[bytes, dict]:
    """Narration plus per-character timing: alignment has characters,
    character_start_times_seconds and character_end_times_seconds."""
    payload = {"text": text, "model_id": settings.elevenlabs_tts_model, "voice_settings": _voice_settings(voice_settings)}
    async with httpx.AsyncClient(timeout=180) as client:
        r = await client.post(
            f"{BASE}/v1/text-to-speech/{voice_id}/with-timestamps",
            params={"output_format": "mp3_44100_128"},
            headers=_headers(),
            json=payload,
        )
    _raise(r)
    data = r.json()
    return base64.b64decode(data["audio_base64"]), data.get("alignment") or {}


def word_timings(spoken: str, alignment: dict, text: str) -> list[list[float]] | None:
    """[start, end] seconds for every whitespace-separated word of `text`, which
    must be the tail of `spoken` (the narration may open with a chapter title)."""
    chars = alignment.get("characters") or []
    starts = alignment.get("character_start_times_seconds") or []
    ends = alignment.get("character_end_times_seconds") or []
    if "".join(chars) != spoken or len(starts) != len(chars) or not spoken.endswith(text):
        return None
    offset = len(spoken) - len(text)
    return [
        [round(starts[offset + m.start()], 3), round(ends[offset + m.end() - 1], 3)]
        for m in re.finditer(r"\S+", text)
    ]


async def compose_music(prompt: str, length_ms: int) -> bytes:
    """An instrumental track from a text prompt (Eleven Music)."""
    async with httpx.AsyncClient(timeout=300) as client:
        r = await client.post(
            f"{BASE}/v1/music",
            params={"output_format": "mp3_44100_128"},
            headers=_headers(),
            json={
                "prompt": prompt,
                "music_length_ms": length_ms,
                "model_id": settings.elevenlabs_music_model,
                "force_instrumental": True,
            },
        )
    _raise(r)
    return r.content


# ---------------------------------------------------------------------------
# Image & Video API (flows). Jobs are asynchronous: create, then poll until a
# terminal status. The result's content_url is signed and expires after about
# an hour, so callers download the bytes and store them.
# ---------------------------------------------------------------------------


# A dropped connection (a network blip, a VPN, the service shedding load) is not a failed job.
# The request never left: always safe to try again.
_UNSENT = (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)
# The connection broke after the request was sent: safe to repeat for reads only.
_BROKEN = (httpx.ReadError, httpx.ReadTimeout, httpx.WriteError, httpx.RemoteProtocolError)
_BUSY = {429, 502, 503, 504}
RETRIES = 6


async def _get(client: httpx.AsyncClient, url: str, **kw) -> httpx.Response:
    """A GET (a status check, a download), tried again on dropped connections and busy replies."""
    delay = 1.5
    for attempt in range(RETRIES):
        try:
            r = await client.get(url, **kw)
            if r.status_code not in _BUSY or attempt == RETRIES - 1:
                return r
        except (_UNSENT + _BROKEN) as exc:
            if attempt == RETRIES - 1:
                raise
            log.warning("ElevenLabs connection dropped (%s), trying again in %.0fs", type(exc).__name__, delay)
        await asyncio.sleep(delay)
        delay = min(delay * 2, 30)
    raise AssertionError("unreachable")


async def flow_create(client: httpx.AsyncClient, kind: str, body: dict) -> str:
    """kind is "image" or "video". Returns the generation id. Retries busy replies and connections
    that failed before the request was sent; a connection lost after sending is retried only once,
    since the job may already have started (and been charged)."""
    delay = 2.0
    sent_retry = True
    for attempt in range(RETRIES):
        last = attempt == RETRIES - 1
        try:
            r = await client.post(f"{BASE}/v1/flows/{kind}", headers=_headers(), json=body, timeout=60)
        except _UNSENT as exc:
            if last:
                raise
            log.warning("ElevenLabs %s request could not connect (%s), trying again in %.0fs", kind, type(exc).__name__, delay)
        except _BROKEN as exc:
            if not sent_retry or last:
                raise
            sent_retry = False
            log.warning("ElevenLabs %s request lost its answer (%s), trying once more", kind, type(exc).__name__)
        else:
            if r.status_code not in _BUSY or last:
                _raise(r)
                return r.json()["id"]
        await asyncio.sleep(delay)
        delay = min(delay * 2, 30)
    raise ElevenLabsError(429, "ElevenLabs is busy")


async def flow_wait(client: httpx.AsyncClient, kind: str, generation_id: str,
                    interval: float, timeout: float, max_interval: float | None = None) -> dict:
    """Poll until completed; returns the completed response (content_url, content_mime_type).
    With max_interval, checks start at `interval` and grow gently up to it: a quick job (an image
    takes a second or two) is picked up the moment it is done instead of on a fixed slow beat."""
    waited = 0.0
    while waited < timeout:
        await asyncio.sleep(interval)
        waited += interval
        if max_interval:
            interval = min(interval * 1.25, max_interval)
        r = await _get(client, f"{BASE}/v1/flows/{kind}/{generation_id}", headers=_headers(), timeout=30)
        if r.status_code == 429:
            interval = min(interval * 2, 60)
            continue
        _raise(r)
        data = r.json()
        if data["status"] == "completed":
            return data
        if data["status"] == "failed":
            raise ElevenLabsError(502, f"{kind} generation failed: {data.get('failure_reason')}: "
                                       f"{data.get('error_message')}")
        if waited > 60:  # back off on long jobs, as the docs ask
            interval = min(interval * 2, 60)
    raise ElevenLabsError(504, f"{kind} generation timed out")


async def generate_image(client: httpx.AsyncClient, prompt: str) -> tuple[bytes, str, str]:
    """Returns (image bytes, mime type, generation id)."""
    body = {"model_id": settings.elevenlabs_image_model, "prompt": prompt, "aspect_ratio": "4:3"}
    if settings.elevenlabs_image_model != "gemini-2.5-flash-image":  # that one has no resolution field
        body["resolution"] = settings.elevenlabs_image_resolution
    generation_id = await flow_create(client, "image", body)
    done = await flow_wait(client, "image", generation_id, interval=0.4, timeout=180, max_interval=2)
    data = await _get(client, done["content_url"], timeout=60)
    data.raise_for_status()
    return data.content, done.get("content_mime_type", "image/png"), generation_id


async def generate_video(client: httpx.AsyncClient, prompt: str, start_frame: dict) -> bytes:
    """Animate a page illustration. start_frame is an ElevenLabs ImageReference."""
    body = {
        "model_id": settings.elevenlabs_video_model,
        "prompt": prompt,
        "start_frame": start_frame,
        "aspect_ratio": "16:9",
        "duration_secs": settings.video_duration_secs,
        "resolution": "720p",
        "generate_audio": False,  # the narration is the soundtrack
    }
    generation_id = await flow_create(client, "video", body)
    done = await flow_wait(client, "video", generation_id, interval=10, timeout=900)
    data = await _get(client, done["content_url"], timeout=180)
    data.raise_for_status()
    return data.content
