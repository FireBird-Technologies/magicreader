"""Magicreader's house narrators: original voices designed once with
scripts/make_narrators.py and listed in narrators.json."""

import json
from pathlib import Path

from .config import settings

_FILE = Path(__file__).with_name("narrators.json")
HOUSE: list[dict] = json.loads(_FILE.read_text(encoding="utf-8")) if _FILE.exists() else []
HOUSE_IDS = {n["voice_id"] for n in HOUSE}

# The first house narrator reads by default; the ElevenLabs default only if there are none.
DEFAULT_VOICE_ID = HOUSE[0]["voice_id"] if HOUSE else settings.default_voice_id


def house_name(voice_id: str) -> str | None:
    return next((n["name"] for n in HOUSE if n["voice_id"] == voice_id), None)
