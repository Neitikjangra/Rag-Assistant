"""
Small shared text-formatting utilities used when building user-facing
output (citation snippets, etc.) from raw chunk text.
"""
from __future__ import annotations

import re

_SENTENCE_END_RE = re.compile(r"[.!?](?=\s|$)")


def make_snippet(text: str, max_chars: int = 320) -> str:
    """Truncate `text` for display without cutting off mid-word or
    mid-sentence.

    A naive `text[:max_chars]` slice cuts at an arbitrary character
    position, which regularly produces citation snippets ending
    mid-word (e.g. "...the intell") -- worse than useless for a reader
    trying to judge relevance from the snippet alone. This instead
    prefers to end on a complete sentence if one finishes reasonably
    close to the limit, and otherwise falls back to the last complete
    word, so a snippet never stops partway through one.
    """
    text = text.strip()
    if len(text) <= max_chars:
        return text

    window = text[:max_chars]

    matches = list(_SENTENCE_END_RE.finditer(window))
    if matches:
        cut_at = matches[-1].end()
        if cut_at > max_chars * 0.4:
            return window[:cut_at].strip()

    word_end = window.rfind(" ")
    if word_end > 0:
        window = window[:word_end]
    return window.strip() + "\u2026"