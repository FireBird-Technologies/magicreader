"""Turn an uploaded document into chapters and book pages.

No LLM is involved here, so the book is readable the moment the upload returns.
Illustrations are filled in afterwards by services/illustrator.py.
"""

import io
import re
import statistics
from dataclasses import dataclass, field
from pathlib import Path

SUPPORTED = {".pdf", ".docx", ".txt", ".md", ".markdown"}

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


def _from_pdf(data: bytes) -> tuple[str, list[tuple[str, str]]]:
    import pymupdf

    doc = pymupdf.open(stream=data, filetype="pdf")
    title = (doc.metadata or {}).get("title") or ""
    pages: list[list[tuple[float, str, bool]]] = []  # per PDF page: (font size, text, near top or bottom edge)
    for page in doc:
        height = page.rect.height or 1
        blocks = []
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
                blocks.append((statistics.median(sizes), text, edge))
        pages.append(blocks)
    doc.close()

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
        return title, []

    # the body size is the size most of the words are set in
    weights: dict[float, int] = {}
    for size, text in raw:
        weights[round(size, 1)] = weights.get(round(size, 1), 0) + len(text.split())
    body_size = max(weights, key=weights.get)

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
    return title, out


def pdf_report(data: bytes) -> dict:
    """How many pages the PDF has, and how many carry no text (scans, pictures)."""
    import pymupdf

    with pymupdf.open(stream=data, filetype="pdf") as doc:
        empty = sum(1 for page in doc if not page.get_text("text").strip())
        return {"pdf_pages": doc.page_count, "pdf_pages_without_text": empty}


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


# ---------------------------------------------------------------------------


def parse_document(filename: str, data: bytes) -> ParsedDoc:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED:
        raise ValueError(f"Unsupported file type {ext}. Use PDF, DOCX, TXT or Markdown.")
    if ext == ".pdf":
        title, items = _from_pdf(data)
        # no title in the metadata: the big heading on the first page names the book
        if not title.strip() and items and items[0][0] == "h" and not _looks_like_heading(items[0][1]):
            title, items = items[0][1], items[1:]
    elif ext == ".docx":
        title, items = _from_docx(data)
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
    return ParsedDoc(title=title[:300], chapters=chapters)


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
