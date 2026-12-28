"""Generate the public Library's books and the narrators' portraits.

Reads frontend/src/featured.json and backend/app/narrators.json and fills in whatever
is missing, using the app's own ElevenLabs pipeline:
- page illustrations (JPEG), narration in each book's narrator voice with word
  timings for the ink effect, and each book's music theme
- a painted portrait for every house narrator
- a preview image for every illustration look, all of the same scene

Existing files are skipped, so it is safe to re-run; delete a file to redo it.

    cd backend && .venv/Scripts/python scripts/make_featured.py
"""

import asyncio
import json
import sys
from pathlib import Path

import httpx
import pymupdf

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.config import settings  # noqa: E402
from app.looks import PRESETS, PREVIEW_SCENE  # noqa: E402
from app.services import elevenlabs as el  # noqa: E402

FEATURED = ROOT / "frontend/src/featured.json"
NARRATORS = ROOT / "backend/app/narrators.json"
PUBLIC = ROOT / "frontend/public"
LIMIT = asyncio.Semaphore(2)  # ElevenLabs allows 2 concurrent requests on this plan
PORTRAIT_STYLE = (
    "Post-impressionist oil portrait with thick swirling impasto brushstrokes, deep ultramarine "
    "and prussian-blue palette lit by glowing chrome-yellow light, in the manner of Van Gogh"
)


def out(url: str) -> Path:
    return PUBLIC / url.lstrip("/")


def to_jpeg(data: bytes, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".src")
    tmp.write_bytes(data)
    pix = pymupdf.Pixmap(str(tmp))
    if pix.alpha:
        pix = pymupdf.Pixmap(pix, 0)
    pix.save(str(path), jpg_quality=82)
    tmp.unlink()


async def image(client: httpx.AsyncClient, prompt: str, path: Path, aspect: str) -> None:
    async with LIMIT:
        gen = await el.flow_create(client, "image", {
            "model_id": settings.elevenlabs_image_model,
            "prompt": f"{prompt}. No text, no letters, no watermark.",
            "aspect_ratio": aspect,
            "resolution": settings.elevenlabs_image_resolution,
        })
        done = await el.flow_wait(client, "image", gen, interval=2, timeout=240)
    data = await client.get(done["content_url"], timeout=60)
    data.raise_for_status()
    to_jpeg(data.content, path)
    print("image", path.relative_to(PUBLIC))


async def narrate(page: dict, voice_id: str) -> bool:
    """Narrates a page and stores its word timings on the page; True if it changed."""
    path = out(page["audio"])
    if path.exists() and page.get("words"):
        return False
    async with LIMIT:
        audio, alignment = await el.text_to_speech_timed(page["text"], voice_id, {"stability": 0.5, "similarity_boost": 0.75})
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(audio)
    page["words"] = el.word_timings(page["text"], alignment, page["text"])
    print("audio", path.relative_to(PUBLIC), "timed" if page["words"] else "untimed")
    return True


async def music(prompt: str, path: Path) -> None:
    async with LIMIT:
        data = await el.compose_music(prompt, 60_000)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    print("music", path.relative_to(PUBLIC))


async def main() -> None:
    data = json.loads(FEATURED.read_text(encoding="utf-8"))
    narrators = json.loads(NARRATORS.read_text(encoding="utf-8"))
    voices = {n["slug"]: n["voice_id"] for n in narrators}

    jobs = []
    async with httpx.AsyncClient() as client:
        for book in data["books"]:
            for page in book["pages"]:
                if not out(page["image"]).exists():
                    prompt = f"{page['prompt']}. Recurring: {data['recurring']}. Style: {data['style']}"
                    jobs.append(image(client, prompt, out(page["image"]), "4:3"))
                jobs.append(narrate(page, voices[book["narrator"]]))
            if not out(book["music"]).exists():
                jobs.append(music(book["music_prompt"], out(book["music"])))
        for n in narrators:
            if not out(n["portrait"]).exists():
                jobs.append(image(client, f"{n['portrait_prompt']}. Style: {PORTRAIT_STYLE}", out(n["portrait"]), "3:4"))
        for look in PRESETS:
            if not out(look["image"]).exists():
                jobs.append(image(client, f"{PREVIEW_SCENE}. Style: {look['art_style']}", out(look["image"]), "4:3"))
        results = await asyncio.gather(*jobs, return_exceptions=True)

    FEATURED.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    failed = [r for r in results if isinstance(r, Exception)]
    for r in failed:
        print("FAILED:", r)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    asyncio.run(main())
