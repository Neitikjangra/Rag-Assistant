"""
Pluggable embedding backends.

Production-grade RAG normally uses a neural sentence embedder. But those
models must be downloaded on first use, which fails in network-restricted
environments (CI runners, air-gapped deployments, this very sandbox).
Rather than let that be a hard dependency, `get_embedder()` tries the
neural backend and *transparently* falls back to a TF-IDF + Truncated-SVD
("LSA") embedder that is pure scikit-learn, has zero network dependency,
and still produces fixed-dimensionality dense vectors that FAISS can
index. The rest of the system only ever talks to the `Embedder`
interface, so swapping backends never touches retrieval/generation code.
"""
from __future__ import annotations

import logging
from abc import ABC, abstractmethod

import numpy as np

from app.config import Settings

logger = logging.getLogger(__name__)


class Embedder(ABC):
    name: str
    dimensions: int

    @abstractmethod
    def encode(self, texts: list[str]) -> np.ndarray:
        """Return an (n_texts, dimensions) float32, L2-normalized matrix."""

    def encode_query(self, text: str) -> np.ndarray:
        return self.encode([text])[0]


def _l2_normalize(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1e-12
    return (matrix / norms).astype("float32")


class SentenceTransformerEmbedder(Embedder):
    """Neural embeddings via sentence-transformers. Best retrieval quality;
    requires the model weights to be downloadable (or already cached)."""

    def __init__(self, model_name: str):
        from sentence_transformers import SentenceTransformer

        self.name = f"sentence-transformers:{model_name}"
        self._model = SentenceTransformer(model_name)
        self.dimensions = self._model.get_sentence_embedding_dimension()

    def encode(self, texts: list[str]) -> np.ndarray:
        vectors = self._model.encode(
            texts, convert_to_numpy=True, show_progress_bar=False, normalize_embeddings=True
        )
        return vectors.astype("float32")


class TfidfLsaEmbedder(Embedder):
    """Offline fallback: TF-IDF vectorization followed by Truncated SVD
    (latent semantic analysis) to project into a fixed-size dense space.

    This is deliberately simple and dependency-light -- it is *not* a
    substitute for a neural embedder's semantic understanding, but it is
    deterministic, requires no downloads, and is good enough to
    demonstrate (and unit-test) the full retrieval pipeline anywhere.
    The vectorizer is fit lazily on the first batch of documents it sees
    (i.e. the corpus itself), which is the standard way to use classical
    LSA in a closed-corpus RAG setting.
    """

    def __init__(self, dimensions: int = 256):
        from sklearn.decomposition import TruncatedSVD
        from sklearn.feature_extraction.text import TfidfVectorizer

        self.name = "tfidf-lsa"
        self.dimensions = dimensions
        self._vectorizer = TfidfVectorizer(
            lowercase=True, stop_words="english", ngram_range=(1, 2), max_features=50_000
        )
        self._svd = TruncatedSVD(n_components=dimensions, random_state=42)
        self._fitted = False

    def fit(self, corpus: list[str]) -> None:
        # TruncatedSVD requires n_components < min(n_samples, n_features), so
        # for small corpora (e.g. early in a fresh ingestion, or in tests) we
        # transparently shrink the target dimensionality. `self.dimensions`
        # is kept in sync so callers (the vector store, in particular) always
        # size their FAISS index to match the *actual* output width.
        n_components = min(self.dimensions, max(1, len(corpus) - 1))
        if n_components != self._svd.n_components:
            from sklearn.decomposition import TruncatedSVD

            self._svd = TruncatedSVD(n_components=n_components, random_state=42)
        tfidf = self._vectorizer.fit_transform(corpus)
        self._svd.fit(tfidf)
        self.dimensions = self._svd.n_components
        self._fitted = True

    def encode(self, texts: list[str]) -> np.ndarray:
        if not self._fitted:
            # Deliberately *not* auto-fitting here. This embedder's
            # vectorizer/SVD are corpus-dependent state that must be fit
            # once (via `VectorStore.add_chunks` -> `fit()`) and then
            # persisted/reloaded alongside the FAISS index (see
            # `VectorStore.save`/`load`). Silently fitting on whatever
            # batch happens to call `encode()` first -- which, for a
            # search, would be a single query string -- would produce a
            # near-meaningless, wrongly-dimensioned vector and corrupt
            # the index. Raising here surfaces that misuse immediately
            # instead of failing confusingly downstream in FAISS.
            raise RuntimeError(
                "TfidfLsaEmbedder.encode() called before fit(). Call fit(corpus) on the "
                "full document corpus first (VectorStore.add_chunks does this "
                "automatically for ingestion; a persisted index must restore embedder "
                "state via VectorStore.load() before it can serve queries)."
            )
        tfidf = self._vectorizer.transform(texts)
        vectors = self._svd.transform(tfidf)
        return _l2_normalize(vectors)

    # -- persistence helpers ---------------------------------------------
    # The vectorizer/SVD are corpus-dependent, unlike a neural embedder's
    # fixed weights, so they must travel with the index rather than be
    # reconstructed fresh on every process start.
    def get_state(self) -> dict:
        return {
            "vectorizer": self._vectorizer,
            "svd": self._svd,
            "fitted": self._fitted,
            "dimensions": self.dimensions,
        }

    def load_state(self, state: dict) -> None:
        self._vectorizer = state["vectorizer"]
        self._svd = state["svd"]
        self._fitted = state["fitted"]
        self.dimensions = state["dimensions"]


def get_embedder(settings: Settings) -> Embedder:
    backend = settings.embedding_backend
    if backend in ("auto", "sentence-transformers"):
        try:
            embedder = SentenceTransformerEmbedder(settings.sentence_transformer_model)
            logger.info("Using neural embedding backend: %s", embedder.name)
            return embedder
        except Exception as exc:  # noqa: BLE001 - deliberate broad fallback
            if backend == "sentence-transformers":
                raise
            logger.warning(
                "sentence-transformers unavailable (%s). Falling back to offline "
                "TF-IDF/LSA embeddings.",
                exc,
            )
    embedder = TfidfLsaEmbedder(dimensions=settings.tfidf_dimensions)
    logger.info("Using offline embedding backend: %s", embedder.name)
    return embedder
