"""Fill a book's pages with illustrations, as fast as possible.

1. One short LLM call sets the art style, recurring elements and palette.
2. Pages are batched (per chapter, at most BATCH pages) and every batch asks the
   LLM for its scene prompts in parallel. Batches are queued in reading order, so
   the first pages finish first.
3. Each prompt goes straight to fal.ai FLUX schnell (about a second per image),
   and each page is saved the moment its image is ready, so the reader sees
   illustrations appear page by page while the user is already reading.
"""

import asyncio
import logging

import httpx

from ..config import settings
from ..db import SessionLocal
from ..models import Book, Page
from . import llm

log = logging.getLogger(__name__)

BATCH = 8
LLM_CONCURRENCY = 6
IMAGE_CONCURRENCY = 8


async def _generate_image(client: httpx.AsyncClient, prompt: str, art_style: str) -> str:
    response = await client.post(
        f"https://fal.run/{settings.fal_image_model}",
        headers={"Authorization": f"Key {settings.fal_key}"},
        json={
            "prompt": f"{prompt}. Style: {art_style}. No text, no letters, no watermark.",
            "image_size": "landscape_4_3",
            "num_inference_steps": 4,
            "num_images": 1,
            "enable_safety_checker": True,
        },
        timeout=60,
    )
    response.raise_for_status()
    return response.json()["images"][0]["url"]


def _save_page(page_id: int, **fields) -> None:
    with SessionLocal() as db:
        page = db.get(Page, page_id)
        if page:
            for key, value in fields.items():
                setattr(page, key, value)
            db.commit()


async def illustrate_book(book_id: str) -> None:
    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if not book:
            return
        title = book.title
        chapter_titles = list(book.chapters or [])
        pages = [(p.id, p.chapter_index, p.chapter_title, p.text) for p in book.pages]

    try:
        opening = "\n\n".join(text for _, _, _, text in pages[:6])
        style = await asyncio.to_thread(llm.design_style, title, chapter_titles, opening)
        with SessionLocal() as db:
            book = db.get(Book, book_id)
            book.art_style = style["art_style"]
            book.recurring_elements = style["recurring_elements"]
            book.palette = style["palette"]
            db.commit()
    except Exception:
        log.exception("style design failed for %s", book_id)
        style = {"art_style": "warm storybook illustration", "recurring_elements": "none",
                 "palette": llm.FALLBACK_PALETTE}

    batches: list[list[tuple[int, int, str, str]]] = []
    for page in pages:
        if batches and batches[-1][-1][1] == page[1] and len(batches[-1]) < BATCH:
            batches[-1].append(page)
        else:
            batches.append([page])

    llm_gate = asyncio.Semaphore(LLM_CONCURRENCY)
    image_gate = asyncio.Semaphore(IMAGE_CONCURRENCY)
    images_enabled = bool(settings.fal_key)

    async with httpx.AsyncClient() as client:

        async def render(page_id: int, prompt: str) -> None:
            if not images_enabled:
                _save_page(page_id, image_status="skipped")
                return
            async with image_gate:
                try:
                    url = await _generate_image(client, prompt, style["art_style"])
                    _save_page(page_id, image_url=url, image_status="ready")
                except Exception:
                    log.exception("image failed for page %s", page_id)
                    _save_page(page_id, image_status="failed")

        async def run_batch(batch: list[tuple[int, int, str, str]]) -> None:
            async with llm_gate:
                try:
                    scenes = await asyncio.to_thread(
                        llm.write_scenes,
                        style["art_style"],
                        style["recurring_elements"],
                        batch[0][2],
                        [text for _, _, _, text in batch],
                    )
                except Exception:
                    log.exception("scene writing failed for book %s", book_id)
                    scenes = []
            # Never leave a page without a prompt, or it would show as pending forever.
            scenes = list(scenes)[: len(batch)]
            scenes += [f"{batch[0][2]}: {text[:220]}" for _, _, _, text in batch[len(scenes):]]
            for (page_id, *_), scene in zip(batch, scenes):
                _save_page(page_id, scene_prompt=scene)
            await asyncio.gather(*(render(pid, scene) for (pid, *_), scene in zip(batch, scenes)))

        await asyncio.gather(*(run_batch(b) for b in batches))

    with SessionLocal() as db:
        book = db.get(Book, book_id)
        if book:
            book.status = "ready"
            db.commit()


async def regenerate_page(page_id: int) -> None:
    with SessionLocal() as db:
        page = db.get(Page, page_id)
        if not page:
            return
        prompt, art_style = page.scene_prompt or page.text[:300], page.book.art_style
    if not settings.fal_key:
        return
    _save_page(page_id, image_status="pending")
    async with httpx.AsyncClient() as client:
        try:
            url = await _generate_image(client, prompt, art_style or "storybook illustration")
            _save_page(page_id, image_url=url, image_status="ready")
        except Exception:
            log.exception("image regenerate failed for page %s", page_id)
            _save_page(page_id, image_status="failed")
