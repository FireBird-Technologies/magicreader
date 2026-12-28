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


def _from_pdf(data: bytes) -> tuple[str, list[tuple[str, str]]]:
    import pymupdf

    doc = pymupdf.open(stream=data, filetype="pdf")
    title = (doc.metadata or {}).get("title") or ""
    raw: list[tuple[float, str]] = []
    for page in doc:
        for block in page.get_text("dict")["blocks"]:
            if block.get("type") != 0:
                continue
            sizes, parts = [], []
            for line in block["lines"]:
                line_text = "".join(span["text"] for span in line["spans"])
                sizes.extend(span["size"] for span in line["spans"] if span["text"].strip())
                parts.append(line_text)
            text = _clean("\n".join(parts)).replace("\n", " ")
            if text and sizes:
                raw.append((max(sizes), text))
    doc.close()
    if not raw:
        return title, []

    body_size = statistics.median(size for size, _ in raw)
    out: list[tuple[str, str]] = []
    for size, text in raw:
        if re.fullmatch(r"\d{1,4}", text):  # page numbers
            continue
        is_heading = (size >= body_size * 1.25 and len(text) < 90) or _looks_like_heading(text)
        out.append(("h" if is_heading else "p", text))
    return title, out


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
