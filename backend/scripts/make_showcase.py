"""Generate the landing page's sample book: illustrations and narration.

Uses the app's own ElevenLabs client and settings from backend/.env.
Writes into frontend/public/showcase/. Existing files are skipped, so it is safe to
re-run; delete a file to regenerate it.

    cd backend && .venv/Scripts/python scripts/make_showcase.py
"""

import asyncio
import json
import sys
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.config import settings  # noqa: E402
from app.services import elevenlabs as el  # noqa: E402

DATA = json.loads((ROOT / "frontend/src/showcase.json").read_text(encoding="utf-8"))
OUT = ROOT / "frontend/public"


async def image(client: httpx.AsyncClient, prompt: str, path: Path, aspect: str) -> None:
    if path.exists():
        print("skip", path.name)
        return
    body = {
        "model_id": settings.elevenlabs_image_model,
        "prompt": f"{prompt}. Recurring: {DATA['recurring']}. Style: {DATA['style']}. No text, no letters, no watermark.",
        "aspect_ratio": aspect,
        "resolution": settings.elevenlabs_image_resolution,
    }
    gen = await el.flow_create(client, "image", body)
    done = await el.flow_wait(client, "image", gen, interval=2, timeout=240)
    data = await client.get(done["content_url"], timeout=60)
    data.raise_for_status()
    path.write_bytes(data.content)
    print("image", path.name, len(data.content) // 1024, "KB")


LIMIT = asyncio.Semaphore(2)  # ElevenLabs allows 2 concurrent requests on this plan


async def narration(text: str, path: Path) -> None:
    if path.exists():
        print("skip", path.name)
        return
    async with LIMIT:
        audio = await el.text_to_speech(text, DATA["voice_id"], {"stability": 0.5, "similarity_boost": 0.75})
    path.write_bytes(audio)
    print("audio", path.name, len(audio) // 1024, "KB")


async def main() -> None:
    (OUT / "showcase").mkdir(parents=True, exist_ok=True)
    async with httpx.AsyncClient() as client:
        jobs = [image(client, p["prompt"], OUT / p["image"].lstrip("/"), "4:3") for p in DATA["pages"]]
        jobs += [image(client, c["prompt"], OUT / c["image"].lstrip("/"), "3:4") for c in DATA["covers"]]
        jobs += [narration(p["text"], OUT / p["audio"].lstrip("/")) for p in DATA["pages"]]
        results = await asyncio.gather(*jobs, return_exceptions=True)
    failed = [r for r in results if isinstance(r, Exception)]
    for r in failed:
        print("FAILED:", r)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    asyncio.run(main())
