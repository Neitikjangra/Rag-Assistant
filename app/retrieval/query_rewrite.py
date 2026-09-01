"""
Query rewriting / refinement.

User questions are often conversational, ambiguous, or under-specified
relative to how the source documents phrase things ("what about the
pricing?" vs. the document's "Subscription Tiers and Costs"). Rewriting
the query before embedding it can noticeably improve recall.

Two tiers:
  - If an LLM backend is available, ask it to produce a single, more
    retrieval-friendly rewrite of the question (kept short and
    deterministic via low temperature).
  - Otherwise, fall back to a lightweight heuristic rewrite (expanding
    common contractions/abbreviations and stripping filler words) so the
    step is never a hard dependency on an API key.

This is invoked once per query, and again (with the retrieved-so-far
context in mind) inside the agentic retry loop in the LangGraph workflow
if the first pass turns out to be poorly grounded.
"""
from __future__ import annotations

import re

from app.generation.llm import LLMClient

_FILLER_PATTERN = re.compile(
    r"\b(please|could you|can you|i was wondering|just|kind of|sort of|maybe)\b",
    re.IGNORECASE,
)
_ABBREVIATIONS = {
    # Longer/more specific patterns must be checked before shorter ones
    # they overlap with -- e.g. "w/o" must be replaced before "w/", or
    # the "w/" pattern's word-boundary would partially match inside
    # "w/o" first (the boundary between "/" and "o" still counts as a
    # boundary) and corrupt it into "witho" before "w/o" ever gets a
    # chance to match.
    r"\bw/o\b": "without",
    r"\bw/\b": "with",
    r"\bvs\.?\b": "versus",
    r"\bre:\b": "regarding",
    r"\betc\.?\b": "and so on",
}


def heuristic_rewrite(question: str) -> str:
    text = question
    for pattern, replacement in _ABBREVIATIONS.items():
        text = re.sub(pattern, replacement, text, flags=re.IGNORECASE)
    text = _FILLER_PATTERN.sub("", text)
    text = re.sub(r"\s{2,}", " ", text).strip(" ?.!")
    return text or question


_REWRITE_SYSTEM_PROMPT = (
    "You rewrite user questions into a single, concise, keyword-rich search "
    "query optimized for retrieving relevant passages from a document corpus. "
    "Preserve the original meaning and all entities/constraints. Do not answer "
    "the question. Output ONLY the rewritten query, nothing else."
)


def rewrite_query(question: str, llm: LLMClient | None, prior_attempt_failed: bool = False) -> str:
    if llm is None or not llm.is_available:
        return heuristic_rewrite(question)
    try:
        instruction = question
        if prior_attempt_failed:
            instruction = (
                f"{question}\n\n(Note: a previous retrieval attempt for this question "
                "did not surface well-grounded results -- try a broader or differently "
                "phrased search query.)"
            )
        rewritten = llm.generate(
            system_prompt=_REWRITE_SYSTEM_PROMPT,
            user_prompt=instruction,
            max_tokens=100,
        ).strip()
        return rewritten or heuristic_rewrite(question)
    except Exception:  # noqa: BLE001 - never let rewriting break the pipeline
        return heuristic_rewrite(question)
