"""Design Magicreader's house narrators with ElevenLabs Voice Design and save them.

Each narrator is an original character voice described by archetype, not an
imitation of any real person. The first preview of each design is saved to the
ElevenLabs account, and its sample reading is kept as the preview clip.

Writes backend/app/narrators.json and frontend/public/narrators/<slug>.mp3.
Narrators already in the JSON are skipped; remove an entry to redesign it.

    cd backend && .venv/Scripts/python scripts/make_narrators.py
"""

import asyncio
import base64
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.services import elevenlabs as el  # noqa: E402

OUT_JSON = ROOT / "backend/app/narrators.json"
OUT_AUDIO = ROOT / "frontend/public/narrators"

NARRATORS = [
    {
        "slug": "headmaster",
        "name": "Aldous",
        "tagline": "The ancient headmaster",
        "description": (
            "A very old British man in his eighties with a deep, warm, softly gravelly voice. "
            "Gentle and unhurried, with a twinkle of mischief and great kindness, like a wise old "
            "wizard headmaster telling a story by the fire. Received Pronunciation, theatrical "
            "pauses, quietly commanding. Perfect audio quality."
        ),
        "text": (
            "Ah. You have found the old book at last. Sit down, sit down, there is no hurry. "
            "Stories, you see, are rather like candles. They burn best when one does not rush them, "
            "and they light the way for whoever comes after."
        ),
    },
    {
        "slug": "wiseguy",
        "name": "Dante",
        "tagline": "The Jersey wiseguy",
        "description": (
            "An Italian-American man in his late twenties from New Jersey, with a deep, slightly "
            "raspy voice and a thick North Jersey accent. Streetwise, restless and intense, quick "
            "cadence, a little cocky but secretly vulnerable, like a young mobster who wants to be "
            "a screenwriter. Perfect audio quality."
        ),
        "text": (
            "So here's the thing, alright? Everybody's got a story. Mine? Mine's got a little more "
            "blood in it, maybe. But you stick with me, you turn the page, and I swear to God, "
            "you're gonna want to know how it ends."
        ),
    },
    {
        "slug": "philosopher",
        "name": "Everett",
        "tagline": "The mellow philosopher",
        "description": (
            "An older British man who has lived for decades in California, with a deep, mellow, "
            "resonant baritone. Calm, amused and playful, speaking slowly with long thoughtful "
            "pauses, like a mid-century radio lecturer on Eastern philosophy. Warm, slightly "
            "vintage tone, soft laughter in the voice. Perfect audio quality."
        ),
        "text": (
            "You see, the trouble is that we think we are reading the story. But really, if you "
            "look at it rather closely, the story is reading us. The page turns, and so do we, "
            "and that is the whole marvellous game."
        ),
    },
    {
        "slug": "noir",
        "name": "Harlan",
        "tagline": "The midnight noir",
        "description": (
            "A middle-aged American man with a very deep, smoky bass voice. Low, slow and "
            "world-weary, like a hardboiled detective narrating a rainy night in the city. Dry "
            "humour, close to the microphone, intimate and resonant. Perfect audio quality."
        ),
        "text": (
            "It was raining the night she walked into my office, the kind of rain that washes "
            "nothing clean. She had a book under her arm and trouble in her eyes, and I knew "
            "before she said a word that this one would not end well."
        ),
    },
    {
        "slug": "grandmother",
        "name": "Rosalind",
        "tagline": "The fireside grandmother",
        "description": (
            "An elderly British woman in her late seventies with a rich, warm, mature voice and a "
            "soft, slightly husky texture. Gentle, wise and quietly amused, speaking at an unhurried "
            "pace with tender pauses, like a beloved grandmother reading by the fire on a winter "
            "night. Clear, cultured diction. Perfect audio quality."
        ),
        "text": (
            "Come closer, my dear, and pull the blanket up. This is a story I was told when I was "
            "smaller than you, and I have kept it safe all these years. Now it is your turn to hear "
            "it, and one day, perhaps, you will tell it too."
        ),
    },
    {
        "slug": "adventurer",
        "name": "Wren",
        "tagline": "The wide-eyed adventurer",
        "description": (
            "A young American woman in her early twenties with a bright, clear, lively voice. "
            "Curious, warm and expressive, with natural energy and a hint of a smile, like an "
            "enthusiastic young storyteller who can't wait to show you what happens next. Light, "
            "youthful and friendly. Perfect audio quality."
        ),
        "text": (
            "Okay, okay, you have to hear this part. So she opens the door, right, and there's this "
            "whole other world on the other side. Like, glowing trees, a sky that's the wrong colour, "
            "everything. And she just steps through. No map, no plan. Honestly? Same."
        ),
    },
]


LIMIT = asyncio.Semaphore(2)  # ElevenLabs allows 2 concurrent requests on this plan


async def design(n: dict) -> dict:
    async with LIMIT:
        previews = await el.design_previews(n["description"], text=n["text"])
    if not previews:
        raise RuntimeError(f"{n['slug']}: no previews returned")
    first = previews[0]
    async with LIMIT:
        voice_id = await el.save_designed_voice(f"Magicreader {n['name']}", n["description"], first["generated_voice_id"])
    (OUT_AUDIO / f"{n['slug']}.mp3").write_bytes(base64.b64decode(first["audio_base_64"]))
    print("designed", n["name"], voice_id)
    return {"voice_id": voice_id, "slug": n["slug"], "name": n["name"], "tagline": n["tagline"],
            "preview_url": f"/narrators/{n['slug']}.mp3"}


async def main() -> None:
    OUT_AUDIO.mkdir(parents=True, exist_ok=True)
    done = json.loads(OUT_JSON.read_text(encoding="utf-8")) if OUT_JSON.exists() else []
    have = {d["slug"] for d in done}
    todo = [n for n in NARRATORS if n["slug"] not in have]
    results = await asyncio.gather(*(design(n) for n in todo), return_exceptions=True)
    for r in results:
        if isinstance(r, Exception):
            print("FAILED:", r)
        else:
            done.append(r)
    order = [n["slug"] for n in NARRATORS]
    done.sort(key=lambda d: order.index(d["slug"]) if d["slug"] in order else 99)
    OUT_JSON.write_text(json.dumps(done, indent=2) + "\n", encoding="utf-8")
    sys.exit(1 if any(isinstance(r, Exception) for r in results) else 0)


if __name__ == "__main__":
    asyncio.run(main())
