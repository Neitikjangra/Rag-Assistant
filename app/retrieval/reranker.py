"""
Reranking: a second, more precise relevance pass over the vector store's
top-k results.

Bi-encoder similarity (what FAISS search gives us) is fast but
approximate -- it embeds the query and each chunk independently. A
cross-encoder scores the (query, chunk) pair *jointly*, which is
slower but substantially more accurate at the top of the ranking, so we
only ever apply it to the already-small top-k candidate set, not the
whole corpus.

As with embeddings, the cross-encoder model requires a download; if it's
unavailable we fall back to a lexical heuristic (query-term overlap,
rewarding exact phrase and early-position matches) blended with the
original similarity score. This keeps reranking meaningful and testable
without network access.
"""
from __future__ import annotations

import math
import logging
import re
from functools import lru_cache

from app.config import Settings
from app.schemas import RetrievedChunk

logger = logging.getLogger(__name__)

_WORD_RE = re.compile(r"[a-z0-9]+")


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def _tokenize(text: str) -> set[str]:
    return set(_WORD_RE.findall(text.lower()))


def _heuristic_score(query: str, text: str) -> float:
    query_tokens = _tokenize(query)
    if not query_tokens:
        return 0.0
    text_tokens = _tokenize(text)
    overlap = len(query_tokens & text_tokens) / len(query_tokens)
    phrase_bonus = 0.15 if query.lower().strip() in text.lower() else 0.0
    return min(1.0, overlap + phrase_bonus)


@lru_cache(maxsize=1)
def _load_cross_encoder(model_name: str):
    from sentence_transformers import CrossEncoder

    return CrossEncoder(model_name)


class Reranker:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._cross_encoder = None
        self.backend = "heuristic-lexical"
        if settings.use_cross_encoder_reranker:
            try:
                self._cross_encoder = _load_cross_encoder(settings.cross_encoder_model)
                self.backend = f"cross-encoder:{settings.cross_encoder_model}"
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "Cross-encoder reranker unavailable (%s); using lexical heuristic reranker.",
                    exc,
                )

    def rerank(
        self, query: str, candidates: list[RetrievedChunk], top_n: int
    ) -> list[RetrievedChunk]:
        if not candidates:
            return []

        if self._cross_encoder is not None:
            pairs = [(query, c.chunk.text) for c in candidates]
            raw_scores = self._cross_encoder.predict(pairs)
            scored = [
                c.model_copy(update={"rerank_score": _sigmoid(float(s))})
                for c, s in zip(candidates, raw_scores)
            ]
        else:
            scored = []
            for c in candidates:
                lexical = _heuristic_score(query, c.chunk.text)
                # Blend with the original vector similarity so a candidate
                # that was strongly retrieved but has modest literal overlap
                # (e.g. a paraphrase) isn't unfairly buried.
                blended = 0.6 * lexical + 0.4 * c.similarity_score
                scored.append(c.model_copy(update={"rerank_score": blended}))

        scored.sort(key=lambda c: c.rerank_score, reverse=True)
        return scored[:top_n]
