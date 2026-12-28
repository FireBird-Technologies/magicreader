"""The app's one LLM, used through DSPy.

Every module is bound to the same dspy.LM with set_lm(), so there is no global
dspy.configure() and nothing breaks when modules run in worker threads.
Swap the model with LLM_MODEL / LLM_API_BASE / LLM_API_KEY.
"""

import re
from functools import lru_cache

import dspy

from ..config import settings

HEX_RE = re.compile(r"#[0-9a-fA-F]{6}")
FALLBACK_PALETTE = ["#1f2a44", "#e8d5b5", "#c8553d", "#588b8b", "#f2c14e"]


@lru_cache(maxsize=1)
def get_lm() -> dspy.LM:
    return dspy.LM(
        settings.llm_model,
        api_base=settings.llm_api_base or None,
        api_key=settings.llm_api_key or None,
        max_tokens=settings.llm_max_tokens,
        temperature=0.7,
        cache=True,
    )


class BookStyle(dspy.Signature):
    """You are the art director of an illustrated edition of this document.
    Define one visual style that suits its genre and tone, and fix the look of any
    recurring characters or places so every illustration stays consistent.
    For non-fiction, choose an editorial illustration style that depicts the ideas."""

    title: str = dspy.InputField()
    chapter_titles: list[str] = dspy.InputField()
    opening: str = dspy.InputField(desc="The first part of the document")

    art_style: str = dspy.OutputField(
        desc="One sentence: medium, rendering, lighting and mood, e.g. 'soft gouache storybook "
        "painting, warm dusk light, visible paper grain'"
    )
    recurring_elements: str = dspy.OutputField(
        desc="Short fixed visual descriptions of recurring characters, places or motifs; "
        "'none' if there are none"
    )
    palette: list[str] = dspy.OutputField(desc="Exactly 5 hex colours like #1f2a44 that fit the style")


class PageScenes(dspy.Signature):
    """Write one image-generation prompt per page of this chapter.
    Each prompt depicts the single most visual moment or idea on that page, in the given
    art style, keeping recurring elements consistent. Describe subject, setting, composition
    and light. Never ask for written words, letters, captions or logos in the image."""

    art_style: str = dspy.InputField()
    recurring_elements: str = dspy.InputField()
    chapter_title: str = dspy.InputField()
    pages: list[str] = dspy.InputField(desc="Page texts in reading order")

    scenes: list[str] = dspy.OutputField(
        desc="Exactly one prompt per page, same order, each under 60 words"
    )


class _Modules:
    def __init__(self) -> None:
        lm = get_lm()
        self.style = dspy.Predict(BookStyle)
        self.scenes = dspy.Predict(PageScenes)
        self.style.set_lm(lm)
        self.scenes.set_lm(lm)


@lru_cache(maxsize=1)
def modules() -> _Modules:
    return _Modules()


def design_style(title: str, chapter_titles: list[str], opening: str) -> dict:
    result = modules().style(
        title=title, chapter_titles=chapter_titles[:40], opening=opening[:6000]
    )
    palette = [c for c in (result.palette or []) if isinstance(c, str) and HEX_RE.fullmatch(c.strip())]
    palette = [c.strip() for c in palette][:5]
    if len(palette) < 3:
        palette = FALLBACK_PALETTE
    return {
        "art_style": (result.art_style or "").strip(),
        "recurring_elements": (result.recurring_elements or "").strip(),
        "palette": palette,
    }


def write_scenes(art_style: str, recurring: str, chapter_title: str, pages: list[str]) -> list[str]:
    result = modules().scenes(
        art_style=art_style,
        recurring_elements=recurring,
        chapter_title=chapter_title,
        pages=[p[:900] for p in pages],
    )
    scenes = [s.strip() for s in (result.scenes or []) if isinstance(s, str) and s.strip()]
    # Models sometimes return one too few or too many: pad or trim to match.
    while len(scenes) < len(pages):
        scenes.append(f"A scene from '{chapter_title}': {pages[len(scenes)][:200]}")
    return scenes[: len(pages)]
