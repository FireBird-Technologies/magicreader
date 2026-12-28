"""Paint a character portrait for every ElevenLabs library (premade) voice.

Each portrait is an original character imagined from the voice's labels (accent, gender, age,
tone), not a likeness of any real person. Writes frontend/public/voices/<voice_id>.jpg and
backend/app/library_portraits.json, which the voices API uses to attach the portraits.
Voices that already have a portrait are skipped; delete a file to repaint it.

    cd backend && .venv/Scripts/python scripts/make_library_portraits.py
"""

import asyncio
import json
import sys
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "backend/scripts"))

from app.services import elevenlabs as el  # noqa: E402
from make_featured import PORTRAIT_STYLE, image  # noqa: E402

OUT_JSON = ROOT / "backend/app/library_portraits.json"
PUBLIC = ROOT / "frontend/public"

AGES = {"young": "young", "middle_aged": "middle-aged", "middle aged": "middle-aged", "old": "elderly"}
SCENES = [
    "a cosy lamplit study with shelves of books",
    "a moonlit window with swirling stars",
    "a sunlit garden with swirling clouds",
    "a rainy city street at night with glowing lamps",
    "a seaside cliff under a swirling evening sky",
    "a candlelit library with tall arched windows",
    "a golden wheat field at dusk",
    "a snowy village square at twilight",
]


def prompt(v: dict, n: int) -> str:
    labels = v.get("labels") or {}
    name, _, tone = v.get("name", "").partition(" - ")
    gender = {"male": "man", "female": "woman"}.get(labels.get("gender", ""), "person")
    age = AGES.get(labels.get("age", ""), "")
    accent = labels.get("accent", "")
    mood = tone or labels.get("descriptive", "") or "warm"
    use = (labels.get("use_case") or labels.get("use case") or "").replace("_", " ")
    who = " ".join(x for x in (age, accent, gender) if x)
    return (
        f"Head-and-shoulders portrait of an original fictional character, a {who} storyteller whose face and "
        f"bearing feel {mood.lower()}"
        + (f", suited to {use}" if use else "")
        + f", expressive eyes, {SCENES[n % len(SCENES)]} behind them. Style: {PORTRAIT_STYLE}"
    )


async def main() -> None:
    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.get(f"{el.BASE}/v1/voices", headers=el._headers())
    r.raise_for_status()
    voices = [v for v in r.json().get("voices", []) if v.get("category") == "premade"]
    done = json.loads(OUT_JSON.read_text(encoding="utf-8")) if OUT_JSON.exists() else {}

    jobs, ids = [], []
    async with httpx.AsyncClient() as client:
        for n, v in enumerate(sorted(voices, key=lambda v: v["name"])):
            url = f"/voices/{v['voice_id']}.jpg"
            path = PUBLIC / url.lstrip("/")
            if path.exists():
                done[v["voice_id"]] = url
                continue
            ids.append((v["voice_id"], url))
            jobs.append(image(client, prompt(v, n), path, "3:4"))
        results = await asyncio.gather(*jobs, return_exceptions=True)

    for (vid, url), res in zip(ids, results):
        if isinstance(res, Exception):
            print("FAILED:", vid, res)
        else:
            done[vid] = url
    OUT_JSON.write_text(json.dumps(done, indent=2) + "\n", encoding="utf-8")
    print(f"{len(done)} of {len(voices)} library voices have portraits")
    sys.exit(1 if any(isinstance(r, Exception) for r in results) else 0)


if __name__ == "__main__":
    asyncio.run(main())
