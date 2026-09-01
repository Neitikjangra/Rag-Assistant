"""
Structure-aware document chunking.

Splitting priority:
    paragraph -> sentence -> clause -> hard word split

The chunker prefers semantic boundaries and uses sentence-level overlap
instead of arbitrary trailing-word overlap. This prevents chunks from
starting or ending with awkward fragments whenever the source text
contains enough structure to avoid it.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.config import Settings
from app.ingestion.loaders import PageText
from app.schemas import Chunk


# Paragraph boundaries
_PARAGRAPH_SPLIT_RE = re.compile(r"\n\s*\n+")

# Sentence boundaries.
# Unlike the previous expression, this does not require the next character
# to be uppercase/digit, which is useful for extracted PDF text.
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")

# Useful secondary boundaries when a sentence is too large.
_CLAUSE_SPLIT_RE = re.compile(r"(?<=[,;:])\s+")


def _count_tokens(text: str) -> int:
    return len(text.split())


@dataclass
class _RawSpan:
    text: str
    page_number: int | None


def _split_paragraphs(page: PageText) -> list[_RawSpan]:
    parts = [
        p.strip()
        for p in _PARAGRAPH_SPLIT_RE.split(page.text)
        if p.strip()
    ]

    return [
        _RawSpan(
            text=p,
            page_number=page.page_number,
        )
        for p in parts
    ]


def _split_sentences(text: str) -> list[str]:
    sentences = _SENTENCE_SPLIT_RE.split(text)

    return [
        sentence.strip()
        for sentence in sentences
        if sentence.strip()
    ]


def _split_clauses(text: str) -> list[str]:
    clauses = _CLAUSE_SPLIT_RE.split(text)

    return [
        clause.strip()
        for clause in clauses
        if clause.strip()
    ]


def _hard_split(text: str, max_tokens: int) -> list[str]:
    """
    Last-resort split.

    Attempts to preserve punctuation boundaries before falling back
    to a strict word-count split.
    """

    words = text.split()

    if len(words) <= max_tokens:
        return [text.strip()]

    pieces: list[str] = []
    current: list[str] = []

    for word in words:
        current.append(word)

        if len(current) >= max_tokens:
            pieces.append(" ".join(current))
            current = []

    if current:
        pieces.append(" ".join(current))

    return pieces


def _split_oversized_text(
    text: str,
    max_tokens: int,
) -> list[str]:
    """
    Recursively reduce an oversized unit:

        sentence -> clause -> hard word split
    """

    if _count_tokens(text) <= max_tokens:
        return [text.strip()]

    sentences = _split_sentences(text)

    if len(sentences) > 1:
        pieces: list[str] = []

        for sentence in sentences:
            if _count_tokens(sentence) <= max_tokens:
                pieces.append(sentence)
            else:
                pieces.extend(
                    _split_oversized_text(
                        sentence,
                        max_tokens,
                    )
                )

        return pieces

    clauses = _split_clauses(text)

    if len(clauses) > 1:
        pieces = []

        for clause in clauses:
            if _count_tokens(clause) <= max_tokens:
                pieces.append(clause)
            else:
                pieces.extend(
                    _hard_split(
                        clause,
                        max_tokens,
                    )
                )

        return pieces

    return _hard_split(text, max_tokens)


def _sentence_overlap(
    text: str,
    overlap_tokens: int,
) -> str:
    """
    Return trailing complete sentences for overlap.

    We deliberately avoid taking the last N arbitrary words because that
    can create fragments such as:

        "with"
        "abilities, things..."
        "because the..."

    If no complete sentence fits, no overlap is used rather than creating
    an awkward fragment.
    """

    if overlap_tokens <= 0:
        return ""

    sentences = _split_sentences(text)

    if not sentences:
        return ""

    selected: list[str] = []
    total = 0

    for sentence in reversed(sentences):
        sentence_tokens = _count_tokens(sentence)

        if total + sentence_tokens > overlap_tokens:
            break

        selected.insert(0, sentence)
        total += sentence_tokens

    return " ".join(selected).strip()


def chunk_pages(
    pages: list[PageText],
    doc_id: str,
    filename: str,
    settings: Settings,
) -> list[Chunk]:
    """
    Build semantically coherent chunks while preserving page citations.

    Priority:

    1. Paragraph boundaries
    2. Sentence boundaries
    3. Clause boundaries
    4. Hard word split only as a final fallback

    Overlap is sentence-based rather than arbitrary word-based.
    """

    chunks: list[Chunk] = []

    buffer: list[str] = []
    buffer_tokens = 0
    buffer_page: int | None = None
    chunk_index = 0

    def flush() -> str:
        nonlocal buffer
        nonlocal buffer_tokens
        nonlocal buffer_page
        nonlocal chunk_index

        if not buffer:
            return ""

        text = "\n\n".join(buffer).strip()

        if not text:
            buffer = []
            buffer_tokens = 0
            return ""

        # Tiny trailing fragments are merged into the previous chunk
        # only when they belong to the same page.
        can_merge = (
            chunks
            and chunks[-1].page_number == buffer_page
            and _count_tokens(text) < settings.min_chunk_tokens
        )

        if can_merge:
            previous = chunks[-1]

            merged_text = f"{previous.text}\n\n{text}"

            chunks[-1] = previous.model_copy(
                update={
                    "text": merged_text,
                    "token_count": _count_tokens(merged_text),
                }
            )
        else:
            chunks.append(
                Chunk(
                    doc_id=doc_id,
                    filename=filename,
                    text=text,
                    chunk_index=chunk_index,
                    page_number=buffer_page,
                    token_count=_count_tokens(text),
                )
            )

            chunk_index += 1

        buffer = []
        buffer_tokens = 0

        return text

    for page in pages:

        for span in _split_paragraphs(page):

            pieces = _split_oversized_text(
                span.text,
                settings.chunk_size_tokens,
            )

            for piece in pieces:

                piece = piece.strip()

                if not piece:
                    continue

                piece_tokens = _count_tokens(piece)

                # If adding this piece would exceed the budget,
                # emit the current chunk first.
                if (
                    buffer
                    and buffer_tokens + piece_tokens
                    > settings.chunk_size_tokens
                ):
                    previous_text = flush()

                    # Sentence-level overlap only.
                    seed = _sentence_overlap(
                        previous_text,
                        settings.chunk_overlap_tokens,
                    )

                    if seed:
                        buffer = [seed]
                        buffer_tokens = _count_tokens(seed)

                    buffer_page = span.page_number

                buffer.append(piece)
                buffer_tokens += piece_tokens

                if buffer_page is None:
                    buffer_page = span.page_number

        # Preserve page-level citation accuracy.
        flush()
        buffer_page = None

    flush()

    return chunks