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

Size = Literal["tiny", "small", "medium", "large"]
SIZES: tuple[Size, ...] = ("tiny", "small", "medium", "large")

# Output budgets, set here on purpose (not in the environment). A call's size comes from its input:
# up to the input limit of a size, it gets that size's output cap. The caps include GLM-5.4's thinking,
# so they bound how long a call can take. A scene call (about 600 to 1,700 input tokens, mostly the
# instructions) is tiny; the story bible (the whole book condensed) is medium. A call that runs out of
# room is retried one size up (see _run).
INPUT_LIMIT: dict[Size, int] = {"tiny": 2000, "small": 4000, "medium": 8000}
OUTPUT_CAP: dict[Size, int] = {"tiny": 2000, "small": 4000, "medium": 8000, "large": 12000}
# GLM-5.4 always thinks; this is how much: "low" (the least it allows), "high" or "max" (Z.ai's default).
REASONING_EFFORT = "low"


def max_tokens_for(size: Size) -> int:
    return OUTPUT_CAP[size]


@lru_cache(maxsize=4)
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
        # GLM-5.4 always thinks; this sets how much ("low" is the least, Z.ai's default is "max")
        extra_body={"reasoning_effort": REASONING_EFFORT},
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
    engravings, a business report clean editorial photography or diagrams.
    A technical document (a manual, paper, report, textbook, specification, guide or plan)
    gets a technical medium: a clean isometric 3D render, a blueprint or architectural
    drawing, a cutaway or exploded technical illustration, a clear vector infographic, or a
    cartographic map style, so its pages can show how things are built and how they work."""

    title: str = dspy.InputField()
    chapter_titles: list[str] = dspy.InputField()
    document: str = dspy.InputField(desc="The whole document, condensed: passages from the start, middle and end of every chapter")

    theme: str = dspy.OutputField(
        desc="One line: genre, era, setting and mood, e.g. 'Victorian gothic mystery, foggy London, dread'"
    )
    art_style: str = dspy.OutputField(
        desc="One sentence that fits the theme: medium, rendering, lighting and mood, e.g. "
        "'photorealistic 35mm film still, rain-soaked neon street, shallow depth of field' or "
        "'soft gouache storybook painting, warm dusk light, visible paper grain'"
    )
    synopsis: str = dspy.OutputField(
        desc="Under 120 words: what the whole document is about, who is in it and how it unfolds, "
        "so each picture can be drawn knowing the full story"
    )
    recurring_elements: str = dspy.OutputField(
        desc="One line per main character and key place, 'Name: fixed look', e.g. 'Mara: girl of "
        "ten, red wool scarf, dark braid, patched blue coat'. Cover age, build, hair, face, clothing "
        "and one distinguishing detail, so every picture draws them the same. 'none' if there are none"
    )
    palette: list[str] = dspy.OutputField(desc="Exactly 5 hex colours like #1f2a44 that fit the style")
    music_prompt: str = dspy.OutputField(
        desc="Under 40 words: an instrumental background theme for reading this book, with "
        "instruments, tempo and mood; calm enough to sit under a narrator; no vocals"
    )


class PageScenes(dspy.Signature):
    """Write one image-generation prompt per page, like the storyboard of one film.
    Read the whole story, then the chapter, then each page: show the single most visual
    moment of that page as it belongs to this story, never a generic picture of the words.
    Consecutive pages are consecutive shots: keep the same characters, faces, clothing, place,
    time of day and weather from one page to the next unless the text changes them, carry
    on from the previous scene, and vary the framing (wide, medium, close) as a film would.
    Each image is drawn on its own with no memory of the others, so whenever a character or
    place from recurring_elements appears, repeat its fixed look in the prompt.
    When a page explains rather than tells (technical or factual writing), or a scene is
    really about a thing's shape, layout or workings, picture it as a technical illustration
    in the book's style: a chart or graph for numbers, trends and comparisons; a map for
    places, routes and territory; a floor plan, elevation, cutaway or architectural drawing
    for buildings and structures; an exploded view, cross-section or 3D render for objects,
    machines and anatomy; a flow or system diagram for processes and how parts connect.
    Name the kind of diagram, what it shows and its key parts, and show them with shapes,
    arrows, symbols and colour coding instead of written labels.
    Describe subject, setting, composition and light. Never ask for written words, letters,
    captions or logos in the image. Keep every image suitable for all ages: suggest violence,
    injury, death or intimacy through mood, shadow, setting or aftermath, never graphically."""

    art_style: str = dspy.InputField()
    story: str = dspy.InputField(desc="What the whole document is about")
    recurring_elements: str = dspy.InputField(desc="Fixed looks of characters and places")
    chapter_title: str = dspy.InputField()
    chapter: str = dspy.InputField(desc="The whole chapter, condensed")
    previous_scene: str = dspy.InputField(desc="The picture just before these pages; continue from it ('none' at the start)")
    pages: list[str] = dspy.InputField(desc="Page texts in reading order")

    scenes: list[str] = dspy.OutputField(
        desc="Exactly one prompt per page, same order, each under 40 words; a scene or a technical illustration (chart, map, plan, cutaway, 3D object, diagram), whichever shows the page best"
    )


class GentleScene(dspy.Signature):
    """An image service declined this scene prompt. Rewrite it as the same moment, told
    gently enough for a children's picture book: keep the place, the light, the mood and
    the characters, but show any danger only through atmosphere (a storm, a shadow, an
    empty room after the event). Nothing violent, gory, sexual or frightening in close-up."""

    scene: str = dspy.InputField()
    gentle_scene: str = dspy.OutputField(desc="Under 60 words")


class Condense(dspy.Signature):
    """Retell this passage of a book in fewer words, in the author's own voice and tense.
    Keep the names, the events in their order, the turning points and a line or two of the
    best dialogue; drop repetition, asides and description that adds nothing. Write it as
    the book's prose (no headings, lists or commentary about the text)."""

    chapter_title: str = dspy.InputField()
    passage: str = dspy.InputField()
    target_words: int = dspy.InputField(desc="About how long the retelling should be")
    retelling: str = dspy.OutputField()


class Translate(dspy.Signature):
    """Translate this passage of a book into the target language, as a literary translator would:
    faithful to its meaning, tone, tense and dialogue, reading naturally to a native reader. Keep
    names as they are, and keep its paragraph breaks. Give only the translation (no notes)."""

    chapter_title: str = dspy.InputField()
    passage: str = dspy.InputField()
    language: str = dspy.InputField(desc="The language to translate into")
    translation: str = dspy.OutputField()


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
    if tokens <= INPUT_LIMIT["tiny"]:
        return "tiny"
    if tokens <= INPUT_LIMIT["small"]:
        return "small"
    if tokens <= INPUT_LIMIT["medium"]:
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


def digest(sections: list[tuple[str, str]], budget: int = 24000) -> str:
    """The whole document within about `budget` characters: every chapter is represented by
    its start, middle and end, so the story bible sees all of it, not just the opening."""
    sections = [(t, x) for t, x in sections if x.strip()]
    if not sections:
        return ""
    share = max(240, budget // len(sections))
    parts = []
    for title, text in sections:
        if len(text) <= share:
            part = text
        else:
            third = share // 3
            mid = len(text) // 2
            part = f"{text[:third]} [...] {text[mid - third // 2: mid + third // 2]} [...] {text[-third:]}"
        parts.append(f"## {title}\n{part}")
    return "\n\n".join(parts)[: budget + 2000]


def chapter_sections(pages: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """(chapter title, text) per chapter, from pages given as (chapter title, text) in order."""
    out: list[tuple[str, str]] = []
    for title, text in pages:
        if out and out[-1][0] == title:
            out[-1] = (title, out[-1][1] + "\n\n" + text)
        else:
            out.append((title, text))
    return out


def design_style(title: str, chapter_titles: list[str], document: str) -> dict:
    """Theme, art direction, story bible and music for a book, from the whole document
    (see digest). Without an LLM key, or if the call fails, a keyword reading picks a theme."""
    if not settings.llm_api_key:
        return guess_style(title, chapter_titles, document)
    try:
        result = _run(
            BookStyle,
            title=title, chapter_titles=chapter_titles[:80], document=document[:26000]
        )
    except Exception:
        log.exception("style design failed, guessing the theme from keywords")
        return guess_style(title, chapter_titles, opening)
    fallback = guess_style(title, chapter_titles, document)
    palette = [c for c in (result.palette or []) if isinstance(c, str) and HEX_RE.fullmatch(c.strip())]
    palette = [c.strip() for c in palette][:5]
    if len(palette) < 3:
        palette = fallback["palette"]
    return {
        "theme": (getattr(result, "theme", "") or fallback["theme"]).strip(),
        "art_style": (result.art_style or fallback["art_style"]).strip(),
        "recurring_elements": (result.recurring_elements or "none").strip(),
        "story": (getattr(result, "synopsis", "") or "").strip(),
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


def gentle_scene(scene: str, chapter_title: str) -> str:
    """A softer version of a scene an image service refused to draw."""
    if settings.llm_api_key:
        try:
            text = (_run(GentleScene, scene=scene[:900]).gentle_scene or "").strip()
            if text:
                return text
        except Exception:
            pass
    # no LLM to rewrite it: draw only the place and its mood, which is always safe
    return (f"A quiet, atmospheric view of the setting of '{chapter_title}': the landscape or room, "
            "its light and weather, seen from a distance, peaceful, no people")


def write_scenes(
    art_style: str, recurring: str, chapter_title: str, pages: list[str],
    story: str = "", chapter: str = "", previous_scene: str = "",
) -> list[str]:
    if not settings.llm_api_key:
        raise RuntimeError("no LLM configured")  # the illustrator falls back to the page text
    result = _run(
        PageScenes,
        art_style=art_style,
        story=story or "unknown",
        recurring_elements=recurring or "none",
        chapter_title=chapter_title,
        chapter=chapter[:1500] or "unknown",
        previous_scene=previous_scene or "none",
        pages=[p[:600] for p in pages],
    )
    scenes = [s.strip() for s in (result.scenes or []) if isinstance(s, str) and s.strip()]
    # Models sometimes return one too few or too many: pad or trim to match.
    while len(scenes) < len(pages):
        scenes.append(f"A scene from '{chapter_title}': {pages[len(scenes)][:200]}")
    return scenes[: len(pages)]


_WORD = re.compile(r"[A-Za-z']+")
_SENTENCE = re.compile(r"(?:(?<=[.!?])|(?<=[.!?][\"'\u201d\u2019)]))\s+(?=[A-Z\"'\u201c\u2018(])")
_COMMON = set("""a an and are as at be been but by for from had has have he her his i in into is it its
me my not of on or our she so that the their them then there they this to was we were what when which
who will with would you your said""".split())


def condense(passage: str, target_words: int, chapter_title: str) -> str:
    """The passage retold in about target_words words: by the LLM when there is one,
    otherwise by keeping its most telling sentences in their original order."""
    if settings.llm_api_key:
        try:
            text = (_run(Condense, chapter_title=chapter_title, passage=passage, target_words=target_words).retelling or "").strip()
            if len(text.split()) >= min(25, target_words // 2):
                return text
        except Exception:
            log.warning("condense failed, keeping the key sentences instead", exc_info=True)
    return _key_sentences(passage, target_words)


def translate(passage: str, language: str, chapter_title: str = "") -> str:
    """The passage in `language`; the passage as it was when there is no LLM or it fails."""
    if not settings.llm_api_key or not passage.strip():
        return passage
    try:
        text = (_run(Translate, chapter_title=chapter_title, passage=passage, language=language).translation or "").strip()
        if text:
            return text
    except Exception:
        log.warning("translate failed, keeping the original text", exc_info=True)
    return passage


def _key_sentences(passage: str, target_words: int) -> str:
    paragraphs = [p.strip() for p in passage.split("\n") if p.strip()]
    sents = [(pi, s) for pi, para in enumerate(paragraphs) for s in _SENTENCE.split(para) if s.strip()]
    if sum(len(s.split()) for _, s in sents) <= target_words:
        return passage
    freq: dict[str, int] = {}
    for _, s in sents:
        for w in _WORD.findall(s.lower()):
            if w not in _COMMON and len(w) > 2:
                freq[w] = freq.get(w, 0) + 1
    def score(i: int) -> float:
        ws = [w for w in _WORD.findall(sents[i][1].lower()) if w not in _COMMON and len(w) > 2]
        base = sum(freq[w] for w in ws) / (len(ws) + 4) if ws else 0
        return base + (1.0 if i == 0 else 0)  # the opening sentence sets the scene
    chosen, words = set(), 0
    for i in sorted(range(len(sents)), key=score, reverse=True):
        n = len(sents[i][1].split())
        if words and words + n > target_words * 1.1:
            continue
        chosen.add(i); words += n
        if words >= target_words:
            break
    out, last = [], None
    for i in sorted(chosen):
        pi, s = sents[i]
        if pi == last:
            out[-1] += " " + s.strip()
        else:
            out.append(s.strip())
        last = pi
    return "\n\n".join(out)
