"""Fill a book's pages with illustrations, as fast as possible, and animate pages on request.

1. One short LLM call sets the art style, recurring elements and palette (usually done
   already, while the reader picked a look during setup).
2. The opening page is painted at once from a short prompt made from its own text, with
   no LLM call, so the first picture is ready within seconds, before the reader opens
   the book.
3. The first WAVE pages also get quick prompts from their own text, so the opening of the
   book is painted within seconds. The rest are grouped in waves of WAVE pages whose scene
   prompts (the slow LLM step, one short call per chapter in a wave) are all asked for at
   once and written in reading order.
4. Pages are painted in strict reading order, IMAGE_CONCURRENCY at a time: a page starts the
   moment a slot is free, never held back by a slower page, so the first pages are always
   finished first and the painting never stalls.
5. Each prompt goes straight to the image model (ElevenLabs "Nano Banana 2" or
   fal.ai FLUX schnell, both about a second or two), and each page is saved the
   moment its image is ready, so illustrations appear page by page while the user
   is already reading.

Images and videos are stored under MEDIA_DIR and served from /media, because the
providers' result URLs expire.
"""

import asyncio
import base64
from datetime import datetime, timezone
import logging
import mimetypes
import random
import uuid
from pathlib import Path

import httpx

from ..config import settings
from ..db import SessionLocal
from ..auth import has_paid_plan
from ..models import Book, Page, User
from . import elevenlabs as el
from . import storage
from . import llm

log = logging.getLogger(__name__)

WAVE = 5  # pages painted together, in reading order; the first wave includes the opening page
LLM_CONCURRENCY = 8
IMAGE_CONCURRENCY = 10
CHAPTER_CONTEXT = 1500  # characters of the chapter digest each scene call gets
VIDEO_GATE = asyncio.Semaphore(2)  # video jobs are long; keep a couple in flight
_video_tasks: set[asyncio.Task] = set()  # strong refs so running jobs are not collected

IMAGE_DIR = Path(settings.media_dir) / "images"
MUSIC_DIR = Path(settings.media_dir) / "music"
VIDEO_DIR = Path(settings.media_dir) / "videos"


def images_enabled() -> bool:
    if settings.image_provider == "fal":
        return bool(settings.fal_key)
    return bool(settings.elevenlabs_api_key)


def _store(folder: Path, data: bytes, mime: str) -> str:
    folder.mkdir(parents=True, exist_ok=True)
    ext = mimetypes.guess_extension(mime) or ".bin"
    if ext == ".jpe":
        ext = ".jpg"
    name = f"{uuid.uuid4().hex}{ext}"
    (folder / name).write_bytes(data)
    return f"/media/{folder.name}/{name}"


def _full_prompt(prompt: str, art_style: str) -> str:
    return f"{prompt}. Style: {art_style}. No text, no letters, no watermark."


async def _generate_image(client: httpx.AsyncClient, prompt: str, art_style: str) -> tuple[str, str | None]:
    """Returns (local URL, ElevenLabs generation id or None)."""
    full = _full_prompt(prompt, art_style)
    if settings.image_provider == "fal":
        r = await client.post(
            f"https://fal.run/{settings.fal_image_model}",
            headers={"Authorization": f"Key {settings.fal_key}"},
            json={"prompt": full, "image_size": "landscape_4_3", "num_inference_steps": 4,
                  "num_images": 1, "enable_safety_checker": True},
            timeout=60,
        )
        r.raise_for_status()
        img = await client.get(r.json()["images"][0]["url"], timeout=60)
        img.raise_for_status()
        return _store(IMAGE_DIR, img.content, img.headers.get("content-type", "image/jpeg")), None

    data, mime, generation_id = await el.generate_image(client, full)
    return _store(IMAGE_DIR, data, mime), generation_id


def quick_scene(chapter_title: str, text: str, recurring: str) -> str:
    """A scene prompt straight from the page, with no LLM call: its opening sentences, and
    the fixed looks of the book's characters and places so the first picture matches the rest."""
    words = " ".join(text.split()[:60])
    looks = f" Characters and places: {recurring.strip()[:300]}." if recurring and recurring.strip() else ""
    where = f"From '{chapter_title}'. " if chapter_title else ""
    return f"{where}An illustration of the most vivid moment in this passage: {words}.{looks}"


# ---- the first page, painted early: while the reader is still picking a look in setup

# (page id, art style, page text) -> the painting of it: (url, generation id, scene prompt), or None if it failed
_previews: dict[tuple[int, str, str], asyncio.Task] = {}


def start_preview(page_id: int, chapter_title: str, text: str, recurring: str, art_style: str) -> None:
    """Paint a draft's first page in a look the reader is considering, in the background. Each look
    is painted once; illustrate_book uses the painting if the reader keeps that look and that page."""
    key = (page_id, art_style, text)
    if key in _previews or not images_enabled():
        return
    scene = quick_scene(chapter_title, text, recurring)

    async def paint() -> tuple[str, str | None, str] | None:
        async with httpx.AsyncClient() as client:
            try:
                url, generation_id = await _generate_image(client, scene, art_style)
                return url, generation_id, scene
            except Exception:
                log.warning("preview of page %s failed; it is painted again after setup", page_id, exc_info=True)
                return None

    _previews[key] = asyncio.create_task(paint())


async def _take_preview(page_id: int, art_style: str, text: str) -> tuple[str, str | None, str] | None:
    task = _previews.pop((page_id, art_style, text), None)
    # the other looks tried for this page are not needed any more
    for key in [k for k in _previews if k[0] == page_id]:
        _previews.pop(key, None)
    return await task if task else None


def _declined(exc: Exception) -> bool:
    """The image or video service refused the prompt on content grounds (nothing is charged)."""
    return isinstance(exc, el.ElevenLabsError) and "moderat" in exc.detail.lower()


def _backup_ready() -> bool:
    return bool(settings.backup_image_model and settings.llm_api_key)


async def _backup_image(client: httpx.AsyncClient, prompt: str, art_style: str) -> str:
    """Paint with Z.ai's GLM-Image instead. Returns the stored image's URL."""
    r = await client.post(
        settings.backup_image_url,
        headers={"Authorization": f"Bearer {settings.llm_api_key}"},
        json={"model": settings.backup_image_model, "prompt": _full_prompt(prompt, art_style)[:1000],
              "size": "1472x1088", "quality": "standard"},
        timeout=120,
    )
    r.raise_for_status()
    link = r.json()["data"][0]["url"]
    # the file can take a moment to appear behind its link
    for attempt in range(5):
        img = await client.get(link, timeout=60, follow_redirects=True)
        if img.status_code != 404 or attempt == 4:
            break
        await asyncio.sleep(1.5)
    img.raise_for_status()
    return _store(IMAGE_DIR, img.content, img.headers.get("content-type", "image/png"))


async def _paint(client: httpx.AsyncClient, page_id: int, prompt: str, art_style: str, chapter_title: str) -> None:
    """Paint one page. A scene ElevenLabs declines is tried once more there, told more gently,
    then with Z.ai's GLM-Image; a page ElevenLabs cannot paint for any other reason goes to
    GLM-Image too. Only if that fails as well does the page keep its painted backdrop
    (status "moderated" for a declined scene)."""
    try:
        url, generation_id = await _generate_image(client, prompt, art_style)
    except Exception as exc:
        if not _declined(exc):
            if not _backup_ready():
                raise
            log.warning("page %s: ElevenLabs could not paint it (%s); painting it with %s", page_id, exc, settings.backup_image_model)
            url, generation_id = await _backup_image(client, prompt, art_style), None
        else:
            log.warning("page %s: scene declined by the image service, trying a gentler version", page_id)
            gentle = await asyncio.to_thread(llm.gentle_scene, prompt, chapter_title)
            try:
                url, generation_id = await _generate_image(client, gentle, art_style)
            except Exception as again:
                url = None
                if _backup_ready():
                    log.warning("page %s: declined again; painting it with %s", page_id, settings.backup_image_model)
                    try:
                        url, generation_id = await _backup_image(client, gentle, art_style), None
                    except Exception:
                        log.warning("page %s: %s could not paint it either", page_id, settings.backup_image_model, exc_info=True)
                if url is None:
                    if not _declined(again):
                        raise
                    log.warning("page %s: gentler scene declined too; keeping the backdrop", page_id)
                    _save_page(page_id, image_status="moderated")
                    return
            prompt = gentle
    # a new picture makes any old animation stale
    _save_page(page_id, image_url=url, image_status="ready", image_generation_id=generation_id,
               scene_prompt=prompt, video_url=None, video_status="none")


def _save_page(page_id: int, **fields) -> None:
    with SessionLocal() as db:
        page = db.get(Page, page_id)
        if page:
            for key, value in fields.items():
                setattr(page, key, value)
            db.commit()


def _status(page_id: int) -> str | None:
    with SessionLocal() as db:
        page = db.get(Page, page_id)
        return page.image_status if page else None


def _save_book(book_id: int, **fields) -> None:
    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if book:
            for k, v in fields.items():
                setattr(book, k, v)
            db.commit()


async def compose_book_music(book_id: int, prompt: str) -> None:
    """An instrumental theme for the book, looped under the narration in the reader."""
    try:
        data = await el.compose_music(prompt, settings.music_length_secs * 1000)
        _save_book(book_id, music_url=_store(MUSIC_DIR, data, "audio/mpeg"), music_status="ready")
    except Exception:
        log.exception("music failed for book %s", book_id)
        _save_book(book_id, music_status="failed")


async def illustrate_book(book_id: int) -> None:
    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if not book:
            return
        title = book.title
        chapter_titles = list(book.chapters or [])
        pages = [(p.id, p.chapter_index, p.chapter_title, p.text) for p in book.pages]
        owner = db.get(User, book.user_id)
        # Some pages become moving paintings at random (paid plan, ElevenLabs configured).
        video_share = settings.video_page_share if owner and has_paid_plan(owner) and settings.elevenlabs_api_key else 0.0
        # The opening scene always moves, on every plan: it is the book's first impression.
        opening = min(book.pages, key=lambda p: p.index).id if book.pages and settings.elevenlabs_api_key else None

        # a look chosen during setup is kept as it is
        chosen = {"art_style": book.art_style, "recurring_elements": book.recurring_elements, "story": book.story,
                  "palette": book.palette, "theme": book.theme, "music_prompt": book.music_prompt} if book.art_style else None

    # the story, a chapter at a time: what every scene is written against
    sections = llm.chapter_sections([(title_, text) for _, _, title_, text in pages])
    chapter_text = {t: llm.digest([(t, x)], budget=CHAPTER_CONTEXT) for t, x in sections}

    if chosen:
        style = chosen
    else:
        try:
            style = await asyncio.to_thread(llm.design_style, title, chapter_titles, llm.digest(sections))
            with SessionLocal() as db:
                book = db.get(Book, book_id)
                book.art_style = style["art_style"]
                book.recurring_elements = style["recurring_elements"]
                book.story = style.get("story", "")
                book.palette = style["palette"]
                book.theme = style.get("theme", "")
                book.music_prompt = style.get("music_prompt", "")
                db.commit()
        except Exception:
            log.exception("style design failed for %s", book_id)
            style = llm.guess_style(title, chapter_titles, "")

    # The book's music theme is composed alongside the illustrations.
    if settings.book_music and settings.elevenlabs_api_key and style.get("music_prompt"):
        _save_book(book_id, music_status="pending")
        task = asyncio.create_task(compose_book_music(book_id, style["music_prompt"]))
        _video_tasks.add(task)
        task.add_done_callback(_video_tasks.discard)

    # the opening page is painted on its own, at once (see quick_scene, and the preview from setup)
    first_page = next((p for p in pages if p[0] == opening), pages[0] if pages else None)
    rest = [p for p in pages if p is not first_page]
    # the next pages of the opening also get quick prompts, so the first WAVE pages are painted in seconds
    opening_wave, rest = rest[: WAVE - 1], rest[WAVE - 1:]
    waves = [rest[i:i + WAVE] for i in range(0, len(rest), WAVE)]
    llm_gate = asyncio.Semaphore(LLM_CONCURRENCY)
    image_gate = asyncio.Semaphore(IMAGE_CONCURRENCY)
    enabled = images_enabled()
    opening_video: list[asyncio.Task] = []

    async with httpx.AsyncClient() as client:

        async def render(page_id: int, prompt: str, chapter_title: str) -> None:
            if not enabled:
                _save_page(page_id, image_status="skipped")
                return
            async with image_gate:
                try:
                    await _paint(client, page_id, prompt, style["art_style"], chapter_title)
                    first = page_id == opening
                    if (first or random.random() < video_share) and _status(page_id) == "ready":
                        _save_page(page_id, video_status="pending")
                        task = asyncio.create_task(animate_page(page_id))
                        _video_tasks.add(task)
                        task.add_done_callback(_video_tasks.discard)
                        if first:
                            opening_video.append(task)
                except Exception:
                    log.exception("image failed for page %s", page_id)
                    _save_page(page_id, image_status="failed")

        paintings: list[asyncio.Task] = []
        if first_page:
            page_id, _, chapter_title, text = first_page
            early = await _take_preview(page_id, style["art_style"], text)
            if early and enabled:
                # painted while the reader picked this look: keep it
                url, generation_id, scene = early
                _save_page(page_id, image_url=url, image_status="ready", image_generation_id=generation_id,
                           scene_prompt=scene, video_url=None, video_status="none")
                if page_id == opening:
                    _save_page(page_id, video_status="pending")
                    task = asyncio.create_task(animate_page(page_id))
                    _video_tasks.add(task)
                    task.add_done_callback(_video_tasks.discard)
                    opening_video.append(task)
            else:
                scene = quick_scene(chapter_title, text, style.get("recurring_elements", ""))
                _save_page(page_id, scene_prompt=scene)
                paintings.append(asyncio.create_task(render(page_id, scene, chapter_title)))

        async def write_wave(wave: list[tuple[int, int, str, str]]) -> list[tuple[int, str, str]]:
            """Scene prompts for one wave: one short LLM call per chapter in it, at the same time."""
            runs: list[list[tuple[int, int, str, str]]] = []
            for page in wave:
                if runs and runs[-1][-1][1] == page[1]:
                    runs[-1].append(page)
                else:
                    runs.append([page])

            async def one(run: list[tuple[int, int, str, str]]) -> list[tuple[int, str, str]]:
                chapter_title = run[0][2]
                async with llm_gate:
                    try:
                        scenes = await asyncio.to_thread(
                            llm.write_scenes,
                            style["art_style"],
                            style.get("recurring_elements", ""),
                            chapter_title,
                            [text for _, _, _, text in run],
                            style.get("story", ""),
                            chapter_text.get(chapter_title, ""),
                        )
                    except Exception:
                        log.exception("scene writing failed for book %s", book_id)
                        scenes = []
                # Never leave a page without a prompt, or it would show as pending forever.
                scenes = list(scenes)[: len(run)]
                scenes += [f"{chapter_title}: {text[:220]}" for _, _, _, text in run[len(scenes):]]
                for (page_id, *_), scene in zip(run, scenes):
                    _save_page(page_id, scene_prompt=scene)
                return [(page_id, scene, chapter_title) for (page_id, *_), scene in zip(run, scenes)]

            return [pair for part in await asyncio.gather(*(one(r) for r in runs)) for pair in part]

        # the rest of the opening: quick prompts, painted at once
        for page_id, _, chapter_title, text in opening_wave:
            scene = quick_scene(chapter_title, text, style.get("recurring_elements", ""))
            _save_page(page_id, scene_prompt=scene)
            paintings.append(asyncio.create_task(render(page_id, scene, chapter_title)))

        # every wave's prompts are asked for now (the LLM gate serves them in reading order, ahead of
        # the painting). Each page is queued for painting as soon as its wave's prompts are back; the
        # image gate lets them through in that order, IMAGE_CONCURRENCY at a time, with no waiting on
        # a wave's slowest page.
        prompts = [asyncio.create_task(write_wave(w)) for w in waves]
        for prompt_task in prompts:
            paintings.extend(asyncio.create_task(render(pid, scene, chapter)) for pid, scene, chapter in await prompt_task)
        await asyncio.gather(*paintings)
    # the book opens on its moving scene, so it is ready once that is made (or has failed)
    await asyncio.gather(*opening_video, return_exceptions=True)

    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if book:
            book.status = "ready"
            book.ready_at = datetime.now(timezone.utc).replace(tzinfo=None)
            db.commit()


async def regenerate_page(page_id: int) -> None:
    with SessionLocal() as db:
        page = db.get(Page, page_id)
        if not page:
            return
        prompt, art_style, chapter = page.scene_prompt or page.text[:300], page.book.art_style, page.chapter_title
        opening = page.index == 0
    if not images_enabled():
        return
    _save_page(page_id, image_status="pending")
    async with httpx.AsyncClient() as client:
        try:
            await _paint(client, page_id, prompt, art_style or "storybook illustration", chapter)
        except Exception:
            log.exception("image regenerate failed for page %s", page_id)
            _save_page(page_id, image_status="failed")
            return
    # the opening scene moves again once it is redrawn
    if opening and settings.elevenlabs_api_key and _status(page_id) == "ready":
        _save_page(page_id, video_status="pending")
        await animate_page(page_id)


async def animate_page(page_id: int) -> None:
    """Turn a page's illustration into a short silent loop with ElevenLabs (Veo 3.1 Fast)."""
    with SessionLocal() as db:
        page = db.get(Page, page_id)
        if not page or not page.image_url:
            return
        prompt = page.scene_prompt or page.text[:300]
        art_style = page.book.art_style or "storybook illustration"
        generation_id, image_url = page.image_generation_id, page.image_url

    if generation_id:
        start_frame = {"type": "generation", "generation_id": generation_id}
    else:  # image came from another provider: send it inline
        path = Path(settings.media_dir) / image_url.removeprefix("/media/")
        mime = mimetypes.guess_type(path.name)[0] or "image/png"
        start_frame = {"type": "inline_base64", "mime_type": mime,
                       "content_base64": base64.b64encode(path.read_bytes()).decode()}

    motion = (f"Gentle, slow cinematic motion bringing this illustration to life: {prompt}. "
              f"Keep the {art_style} look. Subtle camera drift, no cuts, no text.")
    async with VIDEO_GATE, httpx.AsyncClient() as client:
        try:
            data = await el.generate_video(client, motion, start_frame)
            _save_page(page_id, video_url=await storage.save_video(data), video_status="ready")
        except Exception as exc:
            if _declined(exc):
                # the page simply stays a still painting
                log.warning("page %s: animation declined by the video service", page_id)
                _save_page(page_id, video_status="none")
                return
            log.exception("video failed for page %s", page_id)
            _save_page(page_id, video_status="failed")
