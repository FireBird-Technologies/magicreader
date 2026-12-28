"""Download a book as EPUB, PDF or a narrated MP4.

EPUB and PDF are built on request from the pages and their illustrations.
The MP4 is a background job: every page is narrated (cached narration is reused),
each page's illustration (or its animation) plays for as long as its narration,
the pages are joined, and the book's music theme runs underneath at 30% of the
voice's volume. The finished video is stored like every other video (R2 or local).
"""

import asyncio
import html
import io
import logging
import re
import subprocess
import tempfile
import uuid
import zipfile
from pathlib import Path

import imageio_ffmpeg
import pymupdf

from ..db import SessionLocal
from ..models import Book, Page, User
from . import storage

log = logging.getLogger(__name__)

MUSIC_LEVEL = 0.3  # music sits at 30% of the narration's volume
W, H, FPS = 1280, 720, 30


def slug(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:60] or "book"


async def _image(page: Page) -> bytes | None:
    if not page.image_url:
        return None
    try:
        return await storage.read_media(page.image_url)
    except Exception:
        log.warning("could not read the image for page %s", page.id)
        return None


def _paragraphs(text: str) -> list[str]:
    return [p.strip() for p in re.split(r"\n{2,}", text) if p.strip()]


def _chapter_starts(pages: list[Page]) -> set[int]:
    return {p.index for i, p in enumerate(pages) if i == 0 or pages[i - 1].chapter_index != p.chapter_index}


# ---------------------------------------------------------------------------- EPUB

def _pick(book: Book, only: set[int] | None) -> list[Page]:
    return [p for p in book.pages if only is None or p.index in only]


async def build_epub(book: Book, only: set[int] | None = None) -> bytes:
    pages = _pick(book, only)
    starts = _chapter_starts(pages)
    images = await asyncio.gather(*(_image(p) for p in pages))
    uid = f"urn:uuid:{uuid.uuid5(uuid.NAMESPACE_URL, f'magicreader-book-{book.id}')}"
    t = html.escape(book.title)

    files: dict[str, bytes | str] = {}
    manifest, spine, nav = [], [], []
    files["OEBPS/style.css"] = (
        "body{font-family:Georgia,serif;line-height:1.6;margin:0 1em}"
        "img{width:100%;height:auto;margin:0 0 1em}h1{font-size:1.4em;margin:1em 0 .6em}"
        "p{margin:0 0 .8em;text-indent:0}"
    )
    manifest.append('<item id="css" href="style.css" media-type="text/css"/>')
    cover_id = None
    for i, (p, img) in enumerate(zip(pages, images)):
        body = []
        if img:
            name = f"images/page-{i + 1}.jpg"
            files[f"OEBPS/{name}"] = img
            props = ' properties="cover-image"' if cover_id is None else ""
            cover_id = cover_id or f"img{i}"
            manifest.append(f'<item id="img{i}" href="{name}" media-type="image/jpeg"{props}/>')
            body.append(f'<img src="{name}" alt=""/>')
        if p.index in starts:
            body.append(f"<h1>{html.escape(p.chapter_title)}</h1>")
            nav.append(f'<li><a href="page-{i + 1}.xhtml">{html.escape(p.chapter_title)}</a></li>')
        body += [f"<p>{html.escape(par)}</p>" for par in _paragraphs(p.text)]
        files[f"OEBPS/page-{i + 1}.xhtml"] = (
            '<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html>'
            '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">'
            f'<head><title>{t}</title><link rel="stylesheet" href="style.css"/></head><body>{"".join(body)}</body></html>'
        )
        manifest.append(f'<item id="p{i}" href="page-{i + 1}.xhtml" media-type="application/xhtml+xml"/>')
        spine.append(f'<itemref idref="p{i}"/>')

    files["OEBPS/nav.xhtml"] = (
        '<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html>'
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">'
        f'<head><title>{t}</title></head><body><nav epub:type="toc"><h1>Contents</h1><ol>{"".join(nav)}</ol></nav></body></html>'
    )
    manifest.append('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>')
    files["OEBPS/content.opf"] = (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        f'<dc:identifier id="uid">{uid}</dc:identifier><dc:title>{t}</dc:title><dc:language>en</dc:language>'
        f'<dc:creator>Magicreader</dc:creator><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>'
        f'</metadata><manifest>{"".join(manifest)}</manifest><spine>{"".join(spine)}</spine></package>'
    )
    files["META-INF/container.xml"] = (
        '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
        '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        # the mimetype entry must come first and be stored uncompressed
        z.writestr(zipfile.ZipInfo("mimetype"), "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        for name, data in files.items():
            z.writestr(name, data, compress_type=zipfile.ZIP_DEFLATED)
    return buf.getvalue()


# ---------------------------------------------------------------------------- PDF

async def build_pdf(book: Book, only: set[int] | None = None) -> bytes:
    """Landscape spreads: the illustration on the left, the words on the right."""
    pages = _pick(book, only)
    starts = _chapter_starts(pages)
    images = await asyncio.gather(*(_image(p) for p in pages))
    pw, ph, m = 842, 595, 36  # A4 landscape, in points
    doc = pymupdf.open()

    cover = doc.new_page(width=pw, height=ph)
    cover.draw_rect(cover.rect, color=None, fill=(0.02, 0.04, 0.12))
    first = next((img for img in images if img), None)
    if first:
        cover.insert_image(pymupdf.Rect(0, 0, pw / 2, ph), stream=first, keep_proportion=False)
    cover.insert_textbox(pymupdf.Rect(pw / 2 + m, ph / 2 - 80, pw - m, ph / 2 + 80), book.title,
                         fontsize=30, fontname="tiro", color=(0.98, 0.95, 0.86))
    cover.insert_textbox(pymupdf.Rect(pw / 2 + m, ph - 70, pw - m, ph - m), "An illustrated book made with Magicreader",
                         fontsize=10, fontname="helv", color=(0.96, 0.77, 0.19))

    for p, img in zip(pages, images):
        page = doc.new_page(width=pw, height=ph)
        page.draw_rect(page.rect, color=None, fill=(0.98, 0.96, 0.9))
        if img:
            page.insert_image(pymupdf.Rect(0, 0, pw / 2, ph), stream=img, keep_proportion=False)
        top = m
        if p.index in starts:
            page.insert_textbox(pymupdf.Rect(pw / 2 + m, top, pw - m, top + 60), p.chapter_title,
                                fontsize=20, fontname="tiro", color=(0.06, 0.12, 0.3))
            top += 64
        text = "\n\n".join(_paragraphs(p.text))
        box = pymupdf.Rect(pw / 2 + m, top, pw - m, ph - m - 18)
        for size in (13, 12, 11, 10, 9, 8):  # shrink until the page's words fit
            if page.insert_textbox(box, text, fontsize=size, fontname="tiro", color=(0.13, 0.14, 0.2), lineheight=1.45) >= 0:
                break
        page.insert_textbox(pymupdf.Rect(pw / 2 + m, ph - m - 12, pw - m, ph - m + 4), f"{p.index + 1}",
                            fontsize=8, fontname="helv", color=(0.5, 0.5, 0.55), align=pymupdf.TEXT_ALIGN_RIGHT)
    return doc.tobytes(deflate=True, garbage=3)


# ---------------------------------------------------------------------------- MP4

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def _ff(*args: str) -> None:
    r = subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error", *args], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f"ffmpeg failed: {r.stderr[-800:]}")


def _duration(path: Path) -> float:
    r = subprocess.run([FFMPEG, "-hide_banner", "-i", str(path)], capture_output=True, text=True)
    m = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", r.stderr)
    return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]) if m else 5.0


FIT = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1"


def _segment(visual: Path, is_video: bool, audio: Path, out: Path) -> None:
    dur = _duration(audio) + 0.6  # a breath between pages
    fade = f"fade=t=in:st=0:d=0.4,fade=t=out:st={max(dur - 0.4, 0):.2f}:d=0.4"
    audio_args = ["-i", str(audio), "-af", "apad", "-map", "0:v", "-map", "1:a", "-t", f"{dur:.2f}",
                  "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", str(FPS),
                  "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2"]
    if is_video:
        _ff("-stream_loop", "-1", "-i", str(visual), *audio_args[:2], "-vf", f"{FIT},{fade}", *audio_args[2:], str(out))
    else:
        frames = int(dur * FPS)
        # a slow push-in on the painting (Ken Burns), rendered from a larger frame to stay smooth
        zoom = (f"scale={W * 2}:{H * 2}:force_original_aspect_ratio=increase,crop={W * 2}:{H * 2},"
                f"zoompan=z='min(zoom+0.0004,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={FPS},"
                f"setsar=1,{fade}")
        _ff("-i", str(visual), *audio_args[:2], "-vf", zoom, *audio_args[2:], str(out))


def _title_card(title: str, out: Path) -> None:
    """Three seconds of the title on night blue, drawn with PyMuPDF (no system fonts needed)."""
    card = out.with_suffix(".png")
    doc = pymupdf.open()
    page = doc.new_page(width=W, height=H)
    page.draw_rect(page.rect, color=None, fill=(0.02, 0.04, 0.12))
    page.insert_textbox(pymupdf.Rect(120, H / 2 - 70, W - 120, H / 2 + 90), title, fontsize=54, fontname="tiro",
                        color=(0.98, 0.95, 0.86), align=pymupdf.TEXT_ALIGN_CENTER)
    page.insert_textbox(pymupdf.Rect(120, H - 110, W - 120, H - 70), "Magicreader", fontsize=18, fontname="helv",
                        color=(0.96, 0.77, 0.19), align=pymupdf.TEXT_ALIGN_CENTER)
    page.get_pixmap().save(str(card))
    _ff("-loop", "1", "-i", str(card), "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
        "-vf", f"scale={W}:{H},setsar=1,fade=t=in:st=0:d=0.6,fade=t=out:st=2.4:d=0.6", "-t", "3", "-r", str(FPS),
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2", str(out))


def _save_book(book_id: int, **fields) -> None:
    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if book:
            for k, v in fields.items():
                setattr(book, k, v)
            db.commit()


async def export_video(book_id: int, only: set[int] | None = None) -> None:
    from ..routers.books import narration  # late import: the router imports this module

    try:
        with tempfile.TemporaryDirectory() as tmp, SessionLocal() as db:
            work = Path(tmp)
            book = db.get(Book, book_id)
            owner = db.get(User, book.user_id)
            pages = _pick(book, only)
            title, music_url = book.title, book.music_url if book.music_status == "ready" else None
            segments = [work / "title.mp4"]
            await asyncio.to_thread(_title_card, title, segments[0])

            for i, p in enumerate(pages):
                audio = await narration(db, owner, p)  # reuses cached narration
                if p.video_status == "ready" and p.video_url:
                    visual, is_video = work / f"v{i}.mp4", True
                    visual.write_bytes(await storage.read_media(p.video_url))
                else:
                    img = await _image(p)
                    visual, is_video = work / f"i{i}.jpg", False
                    if img:
                        visual.write_bytes(img)
                    else:  # no picture yet: a plain night-blue frame
                        await asyncio.to_thread(_ff, "-f", "lavfi", "-i", f"color=c=0x0a1a48:s={W}x{H}", "-frames:v", "1", str(visual))
                seg = work / f"s{i}.mp4"
                await asyncio.to_thread(_segment, visual, is_video, audio, seg)
                segments.append(seg)
                _save_book(book_id, export_video_progress=round((i + 1) / len(pages) * 100))

            listing = work / "list.txt"
            listing.write_text("".join(f"file '{s.as_posix()}'\n" for s in segments))
            joined = work / "joined.mp4"
            await asyncio.to_thread(_ff, "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(joined))

            final = joined
            if music_url:
                music = work / "music.mp3"
                music.write_bytes(await storage.read_media(music_url))
                final = work / "final.mp4"
                await asyncio.to_thread(
                    _ff, "-i", str(joined), "-stream_loop", "-1", "-i", str(music),
                    "-filter_complex",
                    f"[1:a]volume={MUSIC_LEVEL}[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]",
                    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(final),
                )
            url = await storage.save_video(final.read_bytes(), folder="exports", filename=f"{slug(title)}-{uuid.uuid4().hex[:8]}.mp4")
        _save_book(book_id, export_video_url=url, export_video_status="ready", export_video_progress=100)
    except Exception:
        log.exception("video export failed for %s", book_id)
        _save_book(book_id, export_video_status="failed")
