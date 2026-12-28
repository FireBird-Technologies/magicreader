"""The app's one LLM, used through DSPy.

Same model everywhere, with three output budgets (LLM_MAX_TOKENS_SMALL / _MEDIUM /
_LARGE). Each call counts its input tokens and picks the size from that
(LLM_SMALL_INPUT_TOKENS / LLM_MEDIUM_INPUT_TOKENS). If a call fails (for example
the answer was cut off at the token limit and could not be parsed) it is retried
one size up, until large.
Predictors are bound with set_lm(), so there is no global dspy.configure() and
nothing breaks when modules run in worker threads.
Swap the model with LLM_MODEL / LLM_API_BASE / LLM_API_KEY.
"""

import json
import logging
import re
from functools import lru_cache
from typing import Literal

import dspy
import litellm

from ..config import settings

HEX_RE = re.compile(r"#[0-9a-fA-F]{6}")
FALLBACK_PALETTE = ["#1f2a44", "#e8d5b5", "#c8553d", "#588b8b", "#f2c14e"]

log = logging.getLogger(__name__)

Size = Literal["small", "medium", "large"]
SIZES: tuple[Size, ...] = ("small", "medium", "large")


def max_tokens_for(size: Size) -> int:
    return {
        "small": settings.llm_max_tokens_small,
        "medium": settings.llm_max_tokens_medium,
        "large": settings.llm_max_tokens_large,
    }[size]


@lru_cache(maxsize=3)
def get_lm(size: Size = "medium") -> dspy.LM:
    return dspy.LM(
        settings.llm_model,
        api_base=settings.llm_api_base or None,
        api_key=settings.llm_api_key or None,
        max_tokens=max_tokens_for(size),
        # Z.ai's recommended sampling for GLM-5.4
        temperature=1.0,
        top_p=0.95,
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


@lru_cache(maxsize=None)
def _predictor(signature: type[dspy.Signature], size: Size) -> dspy.Predict:
    predictor = dspy.Predict(signature)
    predictor.set_lm(get_lm(size))
    return predictor


def count_input_tokens(signature: type[dspy.Signature], inputs: dict) -> int:
    """Tokens in what we send: the task instructions plus every input value."""
    text = signature.instructions + "\n" + json.dumps(inputs, ensure_ascii=False)
    try:
        return litellm.token_counter(model=settings.llm_model, text=text)
    except Exception:
        return len(text) // 4  # rough fallback: about 4 characters per token


def size_for_input(tokens: int) -> Size:
    if tokens <= settings.llm_small_input_tokens:
        return "small"
    if tokens <= settings.llm_medium_input_tokens:
        return "medium"
    return "large"


def _run(signature: type[dspy.Signature], **inputs):
    tokens = count_input_tokens(signature, inputs)
    size = size_for_input(tokens)
    log.info("%s: %d input tokens -> %s budget (%d)", signature.__name__, tokens, size, max_tokens_for(size))
    for attempt in SIZES[SIZES.index(size):]:
        try:
            return _predictor(signature, attempt)(**inputs)
        except Exception:
            if attempt == "large":
                raise
            log.warning("%s failed with the %s budget, retrying one size up", signature.__name__, attempt)


def design_style(title: str, chapter_titles: list[str], opening: str) -> dict:
    result = _run(
        BookStyle,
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
    result = _run(
        PageScenes,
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
