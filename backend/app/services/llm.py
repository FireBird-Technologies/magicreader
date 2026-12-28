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
    """You are the art director and composer of an illustrated, narrated edition of this document.
    First name its theme: genre, era, setting and mood. Then build everything from that theme:
    a visual style that belongs to it, fixed looks for recurring characters or places so every
    image stays consistent, and an instrumental music theme to play while it is read.
    The images do not have to be paintings or cartoons. Choose whatever medium the document
    calls for: photorealistic photography, a cinematic film still, documentary or editorial
    photography, 35mm film, 3D render, watercolour, ink, oil, collage, vintage engraving,
    infographic-style diagrams and more. A thriller may want gritty film stills, a memoir warm
    candid photographs, a children's story gouache, a history book archival photographs or
    engravings, a business report clean editorial photography or diagrams."""

    title: str = dspy.InputField()
    chapter_titles: list[str] = dspy.InputField()
    opening: str = dspy.InputField(desc="The first part of the document")

    theme: str = dspy.OutputField(
        desc="One line: genre, era, setting and mood, e.g. 'Victorian gothic mystery, foggy London, dread'"
    )
    art_style: str = dspy.OutputField(
        desc="One sentence that fits the theme: medium, rendering, lighting and mood, e.g. "
        "'photorealistic 35mm film still, rain-soaked neon street, shallow depth of field' or "
        "'soft gouache storybook painting, warm dusk light, visible paper grain'"
    )
    recurring_elements: str = dspy.OutputField(
        desc="Short fixed visual descriptions of recurring characters, places or motifs; "
        "'none' if there are none"
    )
    palette: list[str] = dspy.OutputField(desc="Exactly 5 hex colours like #1f2a44 that fit the style")
    music_prompt: str = dspy.OutputField(
        desc="Under 40 words: an instrumental background theme for reading this book, with "
        "instruments, tempo and mood; calm enough to sit under a narrator; no vocals"
    )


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
    """Theme, art direction and music for a book. Without an LLM key, or if the call
    fails, a keyword reading of the text picks a theme instead."""
    if not settings.llm_api_key:
        return guess_style(title, chapter_titles, opening)
    try:
        result = _run(
            BookStyle,
            title=title, chapter_titles=chapter_titles[:40], opening=opening[:6000]
        )
    except Exception:
        log.exception("style design failed, guessing the theme from keywords")
        return guess_style(title, chapter_titles, opening)
    fallback = guess_style(title, chapter_titles, opening)
    palette = [c for c in (result.palette or []) if isinstance(c, str) and HEX_RE.fullmatch(c.strip())]
    palette = [c.strip() for c in palette][:5]
    if len(palette) < 3:
        palette = fallback["palette"]
    return {
        "theme": (getattr(result, "theme", "") or fallback["theme"]).strip(),
        "art_style": (result.art_style or fallback["art_style"]).strip(),
        "recurring_elements": (result.recurring_elements or "none").strip(),
        "palette": palette,
        "music_prompt": (getattr(result, "music_prompt", "") or fallback["music_prompt"]).strip(),
    }


# Keyword themes, used when no LLM is configured. First match wins; order matters.
THEMES = [
    ("fantasy", r"\b(dragon|wizard|witch|spell|magic|kingdom|sword|elf|elves|quest|enchant)", {
        "theme": "High fantasy adventure, mythic and wondrous",
        "art_style": "rich fantasy oil painting, luminous magical light, painterly brushwork, epic storybook atmosphere",
        "palette": ["#0f1e45", "#3a2a6b", "#c99a2e", "#e9dcc0", "#5b8fb9"],
        "music_prompt": "Enchanted orchestral fantasy theme, harp, celesta and soft strings, slow and wondrous, gentle woodwinds, no vocals",
    }),
    ("space", r"\b(spaceship|starship|planet|galaxy|alien|robot|android|orbit|cyber|laser|quantum)", {
        "theme": "Science fiction, vast and futuristic",
        "art_style": "photorealistic cinematic film still, anamorphic lens, glowing rim light, atmospheric haze, high detail",
        "palette": ["#050a1f", "#1b2f6e", "#3fd0e0", "#d7e3f4", "#ff7a59"],
        "music_prompt": "Ambient sci-fi soundscape, warm analog synth pads, slow pulsing arpeggios, spacious and calm, no vocals",
    }),
    ("gothic", r"\b(ghost|haunt|grave|blood|vampire|shadow|crypt|curse|murder|corpse|fog)", {
        "theme": "Gothic mystery, shadowed and eerie",
        "art_style": "moody black-and-white film photograph, candlelight and deep shadow, heavy grain, misty atmosphere",
        "palette": ["#0b0d14", "#2b2d42", "#6b2737", "#c9b79c", "#8d99ae"],
        "music_prompt": "Dark gothic chamber music, slow cello and piano, distant music box, suspenseful and hushed, no vocals",
    }),
    ("sea", r"\b(ocean|sea|ship|sail|island|pirate|captain|harbor|harbour|wave|tide)", {
        "theme": "Seafaring adventure, salt wind and open water",
        "art_style": "sweeping maritime oil painting, dramatic sky, foaming waves, golden hour light",
        "palette": ["#0a2342", "#2c6e8f", "#9ad1d4", "#f4e9cd", "#e0a458"],
        "music_prompt": "Sweeping seafaring folk theme, accordion, fiddle and soft strings, rolling waltz tempo, adventurous but calm, no vocals",
    }),
    ("romance", r"\b(love|heart|kiss|wedding|marry|darling|romance|letter|beloved)", {
        "theme": "Romantic drama, tender and wistful",
        "art_style": "candid 35mm film photograph, warm golden-hour light, soft focus, gentle film grain",
        "palette": ["#3d2c4e", "#b56576", "#eaac8b", "#f8edeb", "#6d597a"],
        "music_prompt": "Tender romantic piano theme with soft strings, slow and wistful, warm and intimate, no vocals",
    }),
    ("kids", r"\b(bunny|puppy|kitten|teddy|little bear|toy|bedtime|giggle|mommy|daddy)", {
        "theme": "Children's picture book, playful and cozy",
        "art_style": "bright gouache picture-book illustration, soft rounded shapes, cheerful light, cozy textures",
        "palette": ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#fdf6e3"],
        "music_prompt": "Playful cozy lullaby, glockenspiel, ukulele and soft pizzicato strings, light and gentle, no vocals",
    }),
    ("history", r"\b(king|queen|empire|war|century|battle|revolution|ancient|roman|medieval)", {
        "theme": "Historical narrative, grand and weathered",
        "art_style": "archival-style historical photograph or period engraving, sepia tones, fine detail, museum composition",
        "palette": ["#2b2118", "#6f4e37", "#c19a6b", "#efe6d5", "#4a6670"],
        "music_prompt": "Stately historical theme, lute, harpsichord and low strings, measured tempo, noble and reflective, no vocals",
    }),
    ("business", r"\b(market|strategy|company|customer|revenue|startup|leadership|data|product|research)", {
        "theme": "Non-fiction ideas, clear and modern",
        "art_style": "clean modern editorial photography, natural light, minimal composition, crisp detail",
        "palette": ["#14213d", "#3a86ff", "#ffbe0b", "#f1f1f1", "#8338ec"],
        "music_prompt": "Light modern lo-fi instrumental, soft electric piano, mellow beat, focused and calm, no vocals",
    }),
]
DEFAULT_THEME = {
    "theme": "Literary storytelling, warm and timeless",
    "art_style": "evocative cinematic photograph, natural light, filmic colour grading, shallow depth of field",
    "palette": ["#0a1a48", "#2552a6", "#6fa8dc", "#e8d5b5", "#f4c430"],
    "music_prompt": "Gentle reflective piano and string theme, slow tempo, warm and dreamy, suited to reading, no vocals",
}


def guess_style(title: str, chapter_titles: list[str], opening: str) -> dict:
    text = " ".join([title, *chapter_titles, opening[:8000]]).lower()
    scored = [(len(re.findall(pattern, text)), style) for _, pattern, style in THEMES]
    hits, style = max(scored, key=lambda s: s[0])
    chosen = style if hits >= 2 else DEFAULT_THEME
    return {**chosen, "recurring_elements": "none"}


def write_scenes(art_style: str, recurring: str, chapter_title: str, pages: list[str]) -> list[str]:
    if not settings.llm_api_key:
        raise RuntimeError("no LLM configured")  # the illustrator falls back to the page text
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
