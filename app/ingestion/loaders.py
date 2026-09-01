"""
Multi-format document loading and preprocessing.

Each loader converts a raw file on disk into a list of `PageText` records
(one per logical page for PDFs, one record for flat text/markdown files).
Keeping page boundaries lets us cite "page 4 of report.pdf" later, and
keeping loading, preprocessing, and chunking as separate stages (rather
than one big function) means each concern can be tested and swapped
independently -- e.g. dropping in OCR for scanned PDFs later without
touching chunking logic.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

from app.schemas import DocumentType

PDF_EXTRACTION_VERSION = "layout-v1"


@dataclass
class PageText:
    text: str
    page_number: int | None


class UnsupportedFileTypeError(ValueError):
    pass


def infer_doc_type(filename: str) -> DocumentType:
    suffix = Path(filename).suffix.lower().lstrip(".")
    mapping = {"pdf": DocumentType.pdf, "txt": DocumentType.txt, "md": DocumentType.md,
               "markdown": DocumentType.md}
    if suffix not in mapping:
        raise UnsupportedFileTypeError(
            f"Unsupported file type '.{suffix}'. Supported: pdf, txt, md"
        )
    return mapping[suffix]


def checksum_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


def _clean_text(text: str) -> str:
    """Basic normalization: collapse whitespace, drop null bytes/control chars."""
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _strip_markdown_syntax(text: str) -> str:
    """Light markdown normalization that preserves headings as plain text
    (useful semantic signal for chunking) while removing noisy syntax
    (link targets, emphasis markers, code fences) that would otherwise
    pollute embeddings."""
    text = re.sub(r"```.*?```", lambda m: m.group(0).strip("`"), text, flags=re.S)
    text = re.sub(r"`([^`]*)`", r"\1", text)
    text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", text)  # images
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)  # links
    text = re.sub(r"^#{1,6}\s*", "", text, flags=re.M)  # heading markers
    text = re.sub(r"[*_]{1,3}([^*_]+)[*_]{1,3}", r"\1", text)  # bold/italic
    return text

def load_pdf(path: Path) -> list[PageText]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    pages: list[PageText] = []

    for i, page in enumerate(reader.pages, start=1):
        # Use layout-aware extraction so PDF text follows the
        # visual positioning of the original document more closely.
        raw = page.extract_text(
            extraction_mode="layout",
            layout_mode_space_vertically=False,
        ) or ""

        cleaned = _clean_text(raw)

        if cleaned:
            pages.append(PageText(text=cleaned, page_number=i))

    if not pages:
        raise ValueError(
            f"No extractable text found in '{path.name}'. It may be a scanned "
            "image PDF that requires OCR, which is out of scope for this ingestion step."
        )

    return pages


def load_txt(path: Path) -> list[PageText]:
    raw = path.read_text(encoding="utf-8", errors="ignore")
    cleaned = _clean_text(raw)
    if not cleaned:
        raise ValueError(f"'{path.name}' is empty after cleaning.")
    return [PageText(text=cleaned, page_number=None)]


def load_markdown(path: Path) -> list[PageText]:
    raw = path.read_text(encoding="utf-8", errors="ignore")
    stripped = _strip_markdown_syntax(raw)
    cleaned = _clean_text(stripped)
    if not cleaned:
        raise ValueError(f"'{path.name}' is empty after cleaning.")
    return [PageText(text=cleaned, page_number=None)]


_LOADERS = {
    DocumentType.pdf: load_pdf,
    DocumentType.txt: load_txt,
    DocumentType.md: load_markdown,
}


def load_document(path: Path, doc_type: DocumentType) -> list[PageText]:
    """Dispatch to the correct format-specific loader."""
    return _LOADERS[doc_type](path)
