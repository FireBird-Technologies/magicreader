"""The promo's voiceover: one clip per line, read by Aldous (a house narrator), and their lengths.

Run from bookreader/backend with its venv (it uses the backend's ElevenLabs client and .env):
    python ../promo/scripts/make_vo.py
Writes promo/public/vo-<n>.mp3 and promo/src/vo.json.
"""
import asyncio, json, re, subprocess, sys
from pathlib import Path

sys.path.insert(0, ".")
import imageio_ffmpeg
from app.services import elevenlabs as el

ALDOUS = "VVOHqXAwXzSMfUnuI7MW"
LINES = [
    "Do you remember the first time a book felt like magic?",
    "When the words seemed to glow... and the world inside came alive?",
    "Magicreader brings that feeling back.",
    "Every page, painted. Every word, spoken.",
    "Give it any story, and watch it come to life.",
    "Magicreader.",
]
OUT = Path(__file__).resolve().parents[1]


def seconds(path: Path) -> float:
    err = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-i", str(path)], capture_output=True, text=True).stderr
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", err).groups()
    return round(int(h) * 3600 + int(m) * 60 + float(s), 2)


async def main() -> None:
    lengths = []
    for n, line in enumerate(LINES, 1):
        audio = await el.text_to_speech(line, ALDOUS, {"stability": 0.55, "similarity_boost": 0.8, "speed": 0.92})
        path = OUT / "public" / f"vo-{n}.mp3"
        path.write_bytes(audio)
        lengths.append(seconds(path))
        print(f"vo-{n}.mp3 {lengths[-1]:.2f}s  {line}")
    (OUT / "src" / "vo.json").write_text(json.dumps({"lines": LINES, "seconds": lengths}, indent=2))


asyncio.run(main())
