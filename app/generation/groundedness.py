"""
Groundedness checking (hallucination detection).

After the LLM produces an answer, we don't just trust it -- we verify it.
Each sentence of the answer is checked against the retrieved context
using lexical n-gram overlap (a fast, model-free proxy for "is this
sentence supported by the source text"). Sentences with low overlap are
flagged as unsupported, and an overall groundedness score/label is
attached to the response so the UI can surface a confidence indicator
and the caller can decide whether to trust, retry, or discard the
answer.

This is intentionally a *lexical* check rather than a second LLM call:
it's cheap, deterministic, has no additional API cost/latency, and -
critically - works identically regardless of which LLM backend produced
the answer (including the fully offline extractive fallback).
"""
from __future__ import annotations

import re

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

from app.config import Settings
from app.schemas import GroundednessLabel, GroundednessResult

_WORD_RE = re.compile(r"[a-z0-9]+")


def _tokenize(text: str) -> set[str]:
    """Content-word tokens only. Stopwords ("to", "and", "the", ...) are
    excluded because they overlap between almost any two sentences
    regardless of topic -- left in, they'd silently inflate the overlap
    score and mask genuine hallucinations (a sentence can share several
    stopwords with the context while sharing zero actual facts)."""
    tokens = _WORD_RE.findall(text.lower())
    return {t for t in tokens if t not in ENGLISH_STOP_WORDS}


def _sentence_split(text: str) -> list[str]:
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    sentences = [s.strip() for s in sentences if s.strip()]
    # Parenthetical asides / meta-commentary (e.g. a backend's own
    # disclaimer note) aren't factual claims about the source documents,
    # so they shouldn't be scored as unsupported ones.
    return [s for s in sentences if not (s.startswith("(") and s.endswith(")"))]


_HEDGE_PHRASES = (
    "don't have enough information",
    "does not contain enough information",
    "not enough information",
    "cannot answer",
    "i don't know",
)


def check_groundedness(
    answer: str, context_texts: list[str], settings: Settings
) -> GroundednessResult:
    if any(phrase in answer.lower() for phrase in _HEDGE_PHRASES):
        # The model correctly declined to answer -- that is maximally
        # grounded behavior (no unsupported claims were made), not a
        # failure, so we score it as fully grounded.
        return GroundednessResult(label=GroundednessLabel.grounded, score=1.0)

    context_tokens = _tokenize(" ".join(context_texts))
    sentences = _sentence_split(answer)
    if not sentences:
        return GroundednessResult(label=GroundednessLabel.ungrounded, score=0.0)

    unsupported: list[str] = []
    sentence_scores: list[float] = []
    for sentence in sentences:
        tokens = _tokenize(sentence)
        if not tokens:
            continue
        overlap = len(tokens & context_tokens) / len(tokens)
        sentence_scores.append(overlap)
        if overlap < settings.groundedness_min_overlap:
            unsupported.append(sentence)

    score = sum(sentence_scores) / len(sentence_scores) if sentence_scores else 0.0
    unsupported_ratio = len(unsupported) / len(sentences)

    if unsupported_ratio == 0:
        label = GroundednessLabel.grounded
    elif unsupported_ratio < 1.0:
        # At least one sentence is supported and at least one isn't --
        # a mix, not a wholesale fabrication.
        label = GroundednessLabel.partially_grounded
    else:
        label = GroundednessLabel.ungrounded

    return GroundednessResult(
        label=label, score=round(score, 3), unsupported_sentences=unsupported
    )
