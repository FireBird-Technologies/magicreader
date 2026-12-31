"""Turn an uploaded document into chapters and book pages.

No LLM is involved here, so the book is readable the moment the upload returns.
Illustrations are filled in afterwards by services/illustrator.py.

PDFs: the text layer is read directly, and anything that exists only as a picture (scanned
pages, slides or pages exported as images, text inside figures and callouts, text turned
into outlines) is read with OCR: GLM-OCR through the Z.ai API (several pictures at once), or
RapidOCR on the CPU when the API is not set up or cannot read a picture. See _ocr_regions.
"""

import io
import logging
import os
import re
import statistics
import threading
import base64
import html as html_lib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

from ..config import settings

log = logging.getLogger(__name__)

# .vtt and .srt: call and meeting transcripts (Zoom's "Audio transcript" download is a .vtt)
SUPPORTED = {".pdf", ".docx", ".txt", ".md", ".markdown", ".vtt", ".srt"}

_HEADING_RE = re.compile(
    r"^\s*(chapter|part|book|prologue|epilogue|introduction|preface|afterword|act)\b[\s\w:.\-]{0,80}$",
    re.IGNORECASE,
)
_ROMAN_RE = re.compile(r"^\s*[IVXLC]{1,7}\.?\s*$")


@dataclass
class Chapter:
    title: str
    paragraphs: list[str] = field(default_factory=list)


@dataclass
class ParsedDoc:
    title: str
    chapters: list[Chapter]
    notes: dict = field(default_factory=dict)  # for the setup screen, e.g. PDF pages read with OCR


@dataclass
class PageDraft:
    chapter_index: int
    chapter_title: str
    text: str


def _clean(text: str) -> str:
    text = text.replace("\u00ad", "")
    text = re.sub(r"-\n(\w)", r"\1", text)  # re-join hyphenated line breaks
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def _looks_like_heading(line: str) -> bool:
    line = line.strip()
    if not line or len(line) > 90:
        return False
    return bool(_HEADING_RE.match(line) or _ROMAN_RE.match(line))


# ---------------------------------------------------------------------------
# Extractors: each returns (title_hint, [(kind, text)]) with kind "h" or "p"
# ---------------------------------------------------------------------------


_PAGE_NO_RE = re.compile(r"^(page\s*)?\d{1,4}(\s*(of|/)\s*\d{1,4})?$", re.IGNORECASE)


def _norm(text: str) -> str:
    """A block's text with digits taken out, to spot headers and footers that repeat."""
    return re.sub(r"\d+", "#", text.lower()).strip()


# ---- OCR: text that exists only as a picture

OCR_DPI = 150  # sharp enough for body text, quick to read
OCR_MIN_SHARE = 0.03  # a picture smaller than this share of the page (icons, logos, rules) is not read
OCR_MIN_SCORE = 0.6  # lines the model is less sure of are dropped
OCR_MAX_REGIONS = 40  # per upload with OCR on this server: the upload waits for it
OCR_MAX_REGIONS_API = 100  # with GLM-OCR, which reads several pictures at once on its own servers
OCR_API_WORKERS = 12  # pictures read at the same time with GLM-OCR (on Z.ai's servers)
OCR_JPEG_QUALITY = 85  # pictures are sent as JPEG: a fraction of a PNG's size, so much quicker to upload
OCR_API_TIMEOUT = 90
# GLM-OCR blocks carry no font size: they take the body size, headings twice it (see _from_pdf)
BODY_SIZE, HEADING_SIZE = -1.0, -2.0
OCR_DET_SIDE = 960  # pictures are shrunk to this many pixels on their long side to find the text (the slow step)
OCR_SKIP_IF_TEXT = 15  # a picture already carrying this many words of real text is not read again
# One engine for the whole server, loaded on first use and kept: loading takes a second or two, and
# the engine already uses every core, so pictures are read one after another (the lock).
_ocr = None
_ocr_lock = threading.Lock()
_ocr_broken = False


def _ocr_engine():
    """The RapidOCR engine, or None when it is not installed (then pictures are skipped, as before)."""
    global _ocr, _ocr_broken
    if _ocr is None and not _ocr_broken:
        with _ocr_lock:
            if _ocr is None and not _ocr_broken:
                try:
                    from rapidocr import RapidOCR

                    _ocr = RapidOCR(params={
                        "Global.use_cls": False,  # document text is upright: skip the rotation check
                        "Det.limit_type": "max",
                        "Det.limit_side_len": OCR_DET_SIDE,
                        # more threads than cores slows it down on a small server
                        "EngineConfig.onnxruntime.intra_op_num_threads": min(8, os.cpu_count() or 1),
                    })
                except Exception:
                    _ocr_broken = True
                    log.warning("OCR is not available: text inside PDF images will be skipped", exc_info=True)
    return _ocr


def _ocr_lines(png: bytes, clip, scale: float) -> list[tuple[float, float, float, float, str]]:
    """Text lines found in one rendered region, in page coordinates: (x0, y0, x1, y1, text)."""
    engine = _ocr_engine()
    if engine is None:
        return []
    with _ocr_lock:
        result = engine(png)
    lines = []
    for box, text, score in zip(result.boxes if result.boxes is not None else [], result.txts or [], result.scores or []):
        if score < OCR_MIN_SCORE or not text.strip():
            continue
        xs, ys = [pt[0] for pt in box], [pt[1] for pt in box]
        lines.append((clip.x0 + min(xs) / scale, clip.y0 + min(ys) / scale,
                      clip.x0 + max(xs) / scale, clip.y0 + max(ys) / scale, text.strip()))
    return lines


def _ocr_blocks(lines, text_boxes) -> list[tuple[float, float, str]]:
    """Lines grouped into paragraphs: (y0, estimated font size, text). Lines lying on real PDF
    text are dropped (searchable scans, text printed over a background picture)."""
    import pymupdf

    kept = []
    for x0, y0, x1, y1, text in lines:
        r = pymupdf.Rect(x0, y0, x1, y1)
        area = max(r.get_area(), 1)
        if any((r & b).get_area() / area > 0.5 for b in text_boxes):
            continue
        kept.append((x0, y0, x1, y1, text))
    kept.sort(key=lambda ln: (round(ln[1]), ln[0]))
    blocks: list[list] = []  # [y0, last y1, line heights, texts]
    for x0, y0, x1, y1, text in kept:
        h = y1 - y0
        if blocks:
            b = blocks[-1]
            avg = statistics.mean(b[2])
            if 0 <= y0 - b[1] < 0.9 * avg and 0.7 < h / avg < 1.4:
                b[1], b[2], b[3] = y1, b[2] + [h], b[3] + [text]
                continue
        blocks.append([y0, y1, [h], [text]])
    # a printed line's box is about 1.25 times its font size
    return [(b[0], statistics.median(b[2]) / 1.25, _clean(" ".join(b[3]))) for b in blocks]


def _api_key() -> str:
    return settings.ocr_api_key or settings.llm_api_key


def _use_api() -> bool:
    return settings.ocr_provider == "glm" and bool(_api_key())


def _table_text(markup: str) -> str:
    """An HTML table as readable lines: one row per line, cells joined with a comma."""
    rows = []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", markup, flags=re.S | re.I):
        cells = [html_lib.unescape(re.sub(r"<[^>]+>", " ", c)).strip() for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, flags=re.S | re.I)]
        cells = [" ".join(c.split()) for c in cells if c.strip()]
        if cells:
            rows.append(", ".join(cells) + ".")
    return "\n".join(rows) or " ".join(html_lib.unescape(re.sub(r"<[^>]+>", " ", markup)).split())


def _glm_blocks(png: bytes, clip, text_boxes: list) -> list[tuple[float, float, str]]:
    """One rendered region read with GLM-OCR: (top on the page, size marker, text) per block.
    Pictures and formulas are left out (a formula read aloud as LaTeX helps no one)."""
    import httpx
    import pymupdf

    import time

    body = {"model": settings.ocr_model, "file": "data:image/jpeg;base64," + base64.b64encode(png).decode()}
    for attempt in range(3):
        r = httpx.post(settings.ocr_api_url, headers={"Authorization": f"Bearer {_api_key()}"}, json=body, timeout=OCR_API_TIMEOUT)
        if r.status_code not in (429, 502, 503) or attempt == 2:
            break
        time.sleep(1.5 * (attempt + 1))  # busy: a short pause rather than the slow local fallback
    r.raise_for_status()
    out = []
    for element in [e for page in (r.json().get("layout_details") or []) for e in page]:
        label, native = element.get("label", ""), element.get("native_label", "")
        content = (element.get("content") or "").strip()
        # it sometimes returns an empty Markdown code fence, even as a "heading" ("## ```markdown ```")
        content = re.sub(r"```[a-zA-Z]*", "", content).strip()
        if label not in ("text", "table") or not re.search(r"\w", content.lstrip("#")):
            continue
        # positions come in pixels of the picture sent (or 0 to 1): to page coordinates
        x0, y0, x1, y1 = element.get("bbox_2d") or [0, 0, 0, 0]
        w, h = element.get("width") or 1, element.get("height") or 1
        if max(x0, y0, x1, y1) <= 1:
            w = h = 1
        box = pymupdf.Rect(clip.x0 + x0 / w * clip.width, clip.y0 + y0 / h * clip.height,
                           clip.x0 + x1 / w * clip.width, clip.y0 + y1 / h * clip.height)
        area = max(box.get_area(), 1)
        if any((box & b).get_area() / area > 0.5 for b in text_boxes):
            continue  # the page's real text already has it
        heading = native in ("doc_title", "paragraph_title") or content.startswith("#")
        text = _table_text(content) if label == "table" else _clean(content.lstrip("#").strip()).replace("\n", " ")
        if text:
            out.append((box.y0, HEADING_SIZE if heading else BODY_SIZE, text))
    return out


def _ocr_regions(page, text_blocks: list, words: int) -> list:
    """Where to look for text in pictures on this page: each sizeable picture, or the whole
    page when it has almost no text of its own but does have pictures or outlined drawings.
    A picture with real text already over it (a searchable scan, a slide's text on a background
    photo) is left alone. text_blocks: (rect, word count) of the page's real text."""
    import pymupdf

    area = max(page.rect.get_area(), 1)
    pictures = []
    for info in page.get_image_info():
        r = pymupdf.Rect(info["bbox"]) & page.rect
        if r.is_empty or r.get_area() / area < OCR_MIN_SHARE:
            continue
        covered = sum(n for box, n in text_blocks if r.contains((box.tl + box.br) / 2))
        if covered < OCR_SKIP_IF_TEXT:
            pictures.append(r)
    if words < 15 and (pictures or len(page.get_drawings()) > 40):
        return [page.rect]
    return pictures


def _job_key(number: int, clip) -> tuple:
    return (number, round(clip.x0), round(clip.y0), round(clip.x1), round(clip.y1))


def _render(doc, number: int, clip) -> bytes:
    return doc[number].get_pixmap(dpi=OCR_DPI, clip=clip).tobytes("jpeg", jpg_quality=OCR_JPEG_QUALITY)


def _read_chunk(doc, jobs: list, chunk: list[int]) -> dict[int, list]:
    """Read some pictures at once: rendered now, sent to GLM-OCR together; any it cannot read
    (or all of them, with OCR_PROVIDER=local) are read here with RapidOCR."""
    scale = OCR_DPI / 72
    images = {i: _render(doc, jobs[i][0], jobs[i][1]) for i in chunk}
    found: dict[int, list] = {}
    if _use_api():
        def read(i):
            number, clip, boxes = jobs[i]
            try:
                return i, _glm_blocks(images[i], clip, boxes)
            except Exception as exc:
                log.warning("GLM-OCR could not read a picture on PDF page %s (%s); reading it here instead", number + 1, exc)
                return i, None

        with ThreadPoolExecutor(min(OCR_API_WORKERS, len(chunk))) as pool:
            found = {i: blocks for i, blocks in pool.map(read, chunk) if blocks is not None}
    for i in chunk:
        if i in found or _ocr_engine() is None:
            continue
        number, clip, boxes = jobs[i]
        try:
            found[i] = _ocr_blocks(_ocr_lines(images[i], clip, scale), boxes)
        except Exception:
            log.exception("OCR failed on PDF page %s", number + 1)
    return found


def _from_pdf(data: bytes, ocr_limit: int | None = None, ocr_cache: dict | None = None,
              on_progress=None) -> tuple[str, list[tuple[str, str]], dict]:
    """ocr_limit: read at most this many pictures that ocr_cache does not have yet (None: all; 0: none,
    only what the cache holds). ocr_cache: picture -> text blocks, shared between calls, so the upload
    can read the first pictures and a background task the rest. on_progress(done, total) is called
    after each group of pictures."""
    import pymupdf

    cache: dict = {} if ocr_cache is None else ocr_cache
    doc = pymupdf.open(stream=data, filetype="pdf")
    title = (doc.metadata or {}).get("title") or ""
    # per PDF page: (top, font size, text, near top or bottom edge)
    pages: list[list[tuple[float, float, str, bool]]] = []
    jobs = []  # (page number, clip, text boxes) to read with OCR, rendered only when read
    native_text = []
    for number, page in enumerate(doc):
        height = page.rect.height or 1
        blocks, boxes, counted = [], [], []
        for block in page.get_text("dict", sort=True)["blocks"]:
            if block.get("type") != 0:
                continue
            sizes, parts = [], []
            for line in block["lines"]:
                parts.append("".join(span["text"] for span in line["spans"]))
                sizes.extend(span["size"] for span in line["spans"] if span["text"].strip())
            text = _clean("\n".join(parts)).replace("\n", " ")
            if text and sizes:
                y0, y1 = block["bbox"][1], block["bbox"][3]
                edge = y1 < height * 0.1 or y0 > height * 0.9
                blocks.append((y0, statistics.median(sizes), text, edge))
                boxes.append(pymupdf.Rect(block["bbox"]))
                counted.append((boxes[-1], len(text.split())))
        pages.append(blocks)
        words = sum(len(t.split()) for _, _, t, _ in blocks)
        native_text.append(words > 0)
        cap = OCR_MAX_REGIONS_API if _use_api() else OCR_MAX_REGIONS
        if settings.ocr_provider != "off" and len(jobs) < cap:
            for clip in _ocr_regions(page, counted, words)[: cap - len(jobs)]:
                jobs.append((number, clip, boxes))

    # read the pictures not read yet, in page order, a group at a time
    todo = [i for i, (number, clip, _) in enumerate(jobs) if _job_key(number, clip) not in cache]
    if ocr_limit is not None:
        todo = todo[:ocr_limit]
    for start in range(0, len(todo), OCR_API_WORKERS if _use_api() else 1):
        chunk = todo[start:start + (OCR_API_WORKERS if _use_api() else 1)]
        found = _read_chunk(doc, jobs, chunk)
        for i in chunk:
            cache[_job_key(jobs[i][0], jobs[i][1])] = found.get(i, [])  # a picture that cannot be read is not tried again
        if on_progress:
            on_progress(sum(1 for n, c, _ in jobs if _job_key(n, c) in cache), len(jobs))
    doc.close()

    # put what was read where it sits on the page
    ocr_pages: set[int] = set()
    waiting_pages: set[int] = set()
    for number, clip, _ in jobs:
        key = _job_key(number, clip)
        if key not in cache:
            waiting_pages.add(number)
        elif cache[key]:
            ocr_pages.add(number)
            pages[number].extend((y0, size, text, False) for y0, size, text in cache[key])
    for number in ocr_pages:
        pages[number].sort(key=lambda b: b[0])
    notes = {
        "pdf_pages": len(pages),
        # pages with nothing readable at all, even with OCR (pages still to be read are not counted)
        "pdf_pages_without_text": sum(1 for i, has in enumerate(native_text) if not has and i not in ocr_pages and i not in waiting_pages),
        "pdf_pages_read_from_pictures": len(ocr_pages),
        "pdf_pictures": len(jobs),
        "pdf_pictures_waiting": sum(1 for n, c, _ in jobs if _job_key(n, c) not in cache),
    }
    pages = [[(size, text, edge) for _, size, text, edge in blocks] for blocks in pages]

    # running headers and footers: short blocks at the page edge that repeat on many pages
    repeats: dict[str, int] = {}
    for blocks in pages:
        for key in {_norm(t) for _, t, edge in blocks if edge and len(t) < 120}:
            repeats[key] = repeats.get(key, 0) + 1
    furniture = {k for k, n in repeats.items() if n >= max(3, len(pages) * 0.3)}

    raw = [
        (size, text)
        for blocks in pages
        for size, text, edge in blocks
        if not _PAGE_NO_RE.match(text) and not (edge and _norm(text) in furniture)
    ]
    if not raw:
        return title, [], notes

    # the body size is the size most of the words are set in (GLM-OCR blocks have none of their own)
    weights: dict[float, int] = {}
    for size, text in raw:
        if size > 0:
            weights[round(size, 1)] = weights.get(round(size, 1), 0) + len(text.split())
    body_size = max(weights, key=weights.get) if weights else 10.0
    raw = [(body_size if size == BODY_SIZE else body_size * 2 if size == HEADING_SIZE else size, text) for size, text in raw]

    out: list[tuple[str, str]] = []
    for size, text in raw:
        words = len(text.split())
        # a heading is short, set clearly larger, and does not read like a sentence
        big = size >= body_size * 1.3 and words <= 12 and not text.rstrip().endswith((".", ",", ";", '"', "\u201d"))
        if big or (_looks_like_heading(text) and words <= 12):
            out.append(("h", text))
        elif out and out[-1][0] == "p" and not re.search(r"[.!?:\"\u201d)\]]$", out[-1][1]) and text[:1].islower():
            # a paragraph that carries on over a page break
            out[-1] = ("p", f"{out[-1][1]} {text}")
        else:
            out.append(("p", text))
    return title, out, notes


def _from_docx(data: bytes) -> tuple[str, list[tuple[str, str]]]:
    import docx

    document = docx.Document(io.BytesIO(data))
    title = document.core_properties.title or ""
    out: list[tuple[str, str]] = []
    for para in document.paragraphs:
        text = _clean(para.text)
        if not text:
            continue
        style = (para.style.name or "").lower() if para.style is not None else ""
        if style.startswith("title"):
            title = title or text
            continue
        is_heading = style.startswith("heading") or _looks_like_heading(text)
        out.append(("h" if is_heading else "p", text))
    return title, out


def _from_text(data: bytes, markdown: bool) -> tuple[str, list[tuple[str, str]]]:
    text = data.decode("utf-8", errors="replace").replace("\r\n", "\n")
    title = ""
    out: list[tuple[str, str]] = []
    for chunk in re.split(r"\n\s*\n", text):
        chunk = chunk.strip()
        if not chunk:
            continue
        if markdown and chunk.startswith("#"):
            first, _, rest = chunk.partition("\n")
            level = len(first) - len(first.lstrip("#"))
            heading = first.lstrip("#").strip()
            if level == 1 and not title:
                title = heading
            else:
                out.append(("h", heading))
            if rest.strip():
                out.append(("p", _clean(rest).replace("\n", " ")))
            continue
        if _looks_like_heading(chunk.split("\n")[0]) and "\n" not in chunk:
            out.append(("h", chunk))
            continue
        if markdown:
            chunk = re.sub(r"[*_`]{1,3}", "", chunk)
        out.append(("p", _clean(chunk).replace("\n", " ")))
    return title, out


_CUE_TIME = re.compile(r"^\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->")
_VOICE = re.compile(r"^<v(?:\.[^ >]*)?\s+([^>]+)>(.*?)(?:</v>)?$", re.S)  # Teams and others: <v Name>words</v>
_SPEAKER = re.compile(r"^([^:\n]{1,60}?):\s+(.+)$", re.S)                 # Zoom: "Name: words"
_TRANSCRIPT_PARAGRAPH = 160  # words: one speaker's long stretch is split into paragraphs of about this


def _from_transcript(data: bytes) -> tuple[str, list[tuple[str, str]]]:
    """A call or meeting transcript (WebVTT or SubRip) as paragraphs: the timings and cue numbers go, and
    each speaker's run of lines becomes one paragraph that starts with their name ("Ana: ...")."""
    text = data.decode("utf-8-sig", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
    cues: list[tuple[str, str]] = []  # (speaker, words)
    for block in re.split(r"\n\s*\n", text):
        lines = [ln.strip() for ln in block.strip().split("\n") if ln.strip()]
        timing = next((i for i, ln in enumerate(lines) if _CUE_TIME.match(ln)), None)
        if timing is None:
            continue  # the WEBVTT header, NOTE and STYLE blocks
        words = " ".join(lines[timing + 1:])
        speaker = ""
        voice = _VOICE.match(words)
        if voice:
            speaker, words = voice.group(1).strip(), voice.group(2)
        words = re.sub(r"<[^>]+>", "", words).strip()  # styling tags: <i>, <c.colour>, timestamps
        if not voice:
            named = _SPEAKER.match(words)
            if named and not re.search(r"https?$", named.group(1)):
                speaker, words = named.group(1).strip(), named.group(2).strip()
        if words:
            cues.append((speaker, words))
    if not cues:
        raise ValueError("No spoken lines found in this transcript.")

    out: list[tuple[str, str]] = []
    run_speaker, run = None, []
    def flush() -> None:
        if run:
            joined = " ".join(run)
            out.append(("p", f"{run_speaker}: {joined}" if run_speaker else joined))
            run.clear()
    for speaker, words in cues:
        # a new speaker starts a new paragraph, and so does a long stretch of one speaker
        if speaker != run_speaker or sum(len(w.split()) for w in run) >= _TRANSCRIPT_PARAGRAPH:
            flush()
            run_speaker = speaker
        run.append(words)
    flush()
    return "", out


# ---------------------------------------------------------------------------


def parse_document(filename: str, data: bytes, ocr_limit: int | None = None, ocr_cache: dict | None = None,
                   on_progress=None) -> ParsedDoc:
    """ocr_limit, ocr_cache and on_progress are for PDFs; see _from_pdf."""
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED:
        raise ValueError(f"Unsupported file type {ext}. Use PDF, DOCX, TXT, Markdown or a call transcript (VTT, SRT).")
    notes: dict = {}
    if ext == ".pdf":
        title, items, notes = _from_pdf(data, ocr_limit, ocr_cache, on_progress)
        # no title in the metadata: the big heading on the first page names the book
        if not title.strip() and items and items[0][0] == "h" and not _looks_like_heading(items[0][1]):
            title, items = items[0][1], items[1:]
    elif ext == ".docx":
        title, items = _from_docx(data)
    elif ext in {".vtt", ".srt"}:
        title, items = _from_transcript(data)
    else:
        title, items = _from_text(data, markdown=ext in {".md", ".markdown"})

    chapters: list[Chapter] = []
    for kind, text in items:
        if kind == "h":
            # Consecutive headings ("Chapter 1" then "The Storm") merge into one title.
            if chapters and not chapters[-1].paragraphs:
                chapters[-1].title = f"{chapters[-1].title}: {text}"[:300]
            else:
                chapters.append(Chapter(title=text[:300]))
        else:
            if not chapters:
                chapters.append(Chapter(title="Opening"))
            chapters[-1].paragraphs.append(text)

    chapters = [c for c in chapters if c.paragraphs]
    if not chapters:
        raise ValueError("No readable text found in this document.")

    # A single heading-less wall of text reads better split into sections.
    if len(chapters) == 1 and _word_count(chapters[0].paragraphs) > 2500:
        chapters = _split_into_sections(chapters[0].paragraphs)

    if not title:
        title = Path(filename).stem.replace("_", " ").replace("-", " ").strip().title()
    return ParsedDoc(title=title[:300], chapters=chapters, notes=notes)


def _word_count(paragraphs: list[str]) -> int:
    return sum(len(p.split()) for p in paragraphs)


def _split_into_sections(paragraphs: list[str], target_words: int = 1500) -> list[Chapter]:
    sections: list[Chapter] = []
    current: list[str] = []
    words = 0
    for para in paragraphs:
        current.append(para)
        words += len(para.split())
        if words >= target_words:
            sections.append(Chapter(title=f"Part {len(sections) + 1}", paragraphs=current))
            current, words = [], 0
    if current:
        sections.append(Chapter(title=f"Part {len(sections) + 1}", paragraphs=current))
    return sections


def _split_long_paragraph(para: str, limit: int) -> list[str]:
    if len(para.split()) <= limit:
        return [para]
    sentences = re.split(r"(?<=[.!?])\s+", para)
    out, current = [], []
    for sentence in sentences:
        if current and len(" ".join(current + [sentence]).split()) > limit:
            out.append(" ".join(current))
            current = []
        current.append(sentence)
    if current:
        out.append(" ".join(current))
    return out


def paginate(doc: ParsedDoc, words_per_page: int, max_pages: int) -> list[PageDraft]:
    pages: list[PageDraft] = []
    for ci, chapter in enumerate(doc.chapters):
        buffer: list[str] = []
        words = 0
        for para in chapter.paragraphs:
            for piece in _split_long_paragraph(para, words_per_page):
                n = len(piece.split())
                if buffer and words + n > words_per_page * 1.15:
                    pages.append(PageDraft(ci, chapter.title, "\n\n".join(buffer)))
                    buffer, words = [], 0
                buffer.append(piece)
                words += n
        if buffer:
            pages.append(PageDraft(ci, chapter.title, "\n\n".join(buffer)))
        if len(pages) >= max_pages:
            return pages[:max_pages]
    return pages
