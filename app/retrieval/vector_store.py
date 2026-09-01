"""
FAISS-backed vector index with on-disk persistence and document-scoped
filtering.

Design notes:
  - We use a flat inner-product index (`IndexFlatIP`) over L2-normalized
    vectors, which is mathematically equivalent to cosine similarity.
    For the corpus sizes this project targets (a handful to a few
    thousand documents) an exact flat index is both simpler and more
    accurate than an approximate index (IVF/HNSW); the abstraction below
    makes swapping in an ANN index later a one-line change.
  - Chunk metadata (text, filename, page number, ...) is kept in a
    parallel Python list rather than inside FAISS itself, since FAISS
    only stores vectors. The list index *is* the FAISS row id.
  - "Document-scoped retrieval" (restricting a query to specific
    `doc_ids`) is implemented as a post-filter on an over-fetched top-k,
    which is simple and correct for flat indices; for very large corpora
    this would move to FAISS's `IDSelector` pre-filtering instead.
  - TF-IDF/LSA fallback embeddings are corpus-dependent (the vectorizer
    is fit on the corpus), so adding new documents to an existing index
    built with that backend triggers a full re-embed + rebuild to keep
    every vector in the same latent space. Neural embedders don't need
    this since each text is embedded independently.
"""
from __future__ import annotations

import json
import logging
import pickle
from pathlib import Path

import faiss
import numpy as np

from app.embeddings.embedder import Embedder, TfidfLsaEmbedder
from app.ingestion.loaders import PDF_EXTRACTION_VERSION
from app.schemas import Chunk, RetrievedChunk

logger = logging.getLogger(__name__)


class VectorStore:
    def __init__(self, embedder: Embedder, index_dir: Path):
        self.embedder = embedder
        self.index_dir = index_dir
        self.index_dir.mkdir(parents=True, exist_ok=True)
        self._index: faiss.Index = faiss.IndexFlatIP(embedder.dimensions)
        self._chunks: list[Chunk] = []

    # -- basic accessors -----------------------------------------------------
    @property
    def num_chunks(self) -> int:
        return len(self._chunks)

    @property
    def doc_ids(self) -> set[str]:
        return {c.doc_id for c in self._chunks}

    def get_chunks_for_doc(self, doc_id: str) -> list[Chunk]:
        return [c for c in self._chunks if c.doc_id == doc_id]

    # -- mutation --------------------------------------------------------------
    def add_chunks(self, chunks: list[Chunk]) -> None:
        if not chunks:
            return
        if isinstance(self.embedder, TfidfLsaEmbedder):
            # Corpus-dependent embedder: refit on the *full* combined corpus
            # and rebuild the index from scratch so all vectors stay
            # comparable in the same latent space.
            self._chunks.extend(chunks)
            corpus = [c.text for c in self._chunks]
            self.embedder.fit(corpus)
            vectors = self.embedder.encode(corpus)
            self._index = faiss.IndexFlatIP(self.embedder.dimensions)
            self._index.add(vectors)
        else:
            vectors = self.embedder.encode([c.text for c in chunks])
            self._index.add(vectors)
            self._chunks.extend(chunks)

    def delete_document(self, doc_id: str) -> int:
        """Remove all chunks belonging to a document and rebuild the index
        (FAISS flat indices don't support efficient deletion by id)."""
        remaining = [c for c in self._chunks if c.doc_id != doc_id]
        removed = len(self._chunks) - len(remaining)
        self._chunks = remaining

        if not self._chunks:
            self._index = faiss.IndexFlatIP(self.embedder.dimensions)
            return removed

        if isinstance(self.embedder, TfidfLsaEmbedder):
            # Refit *before* sizing the new index: fitting on a smaller
            # remaining corpus can shrink `embedder.dimensions` (see
            # `TfidfLsaEmbedder.fit`), so the index must be created with
            # the post-fit dimensionality, not the embedder's previous one.
            corpus = [c.text for c in self._chunks]
            self.embedder.fit(corpus)
            vectors = self.embedder.encode(corpus)
        else:
            vectors = self.embedder.encode([c.text for c in self._chunks])

        self._index = faiss.IndexFlatIP(self.embedder.dimensions)
        self._index.add(vectors)
        return removed

    # -- search --------------------------------------------------------------
    def search(
        self, query: str, top_k: int, doc_ids: list[str] | None = None
    ) -> list[RetrievedChunk]:
        if self.num_chunks == 0:
            return []
        query_vector = self.embedder.encode_query(query).reshape(1, -1)

        # Over-fetch when scoping to specific documents so post-filtering
        # still returns up to top_k relevant results.
        fetch_k = min(self.num_chunks, top_k * 6 if doc_ids else top_k)
        scores, indices = self._index.search(query_vector, fetch_k)

        results: list[RetrievedChunk] = []
        for score, idx in zip(scores[0], indices[0]):
            if idx == -1:
                continue
            chunk = self._chunks[idx]
            if doc_ids and chunk.doc_id not in doc_ids:
                continue
            results.append(RetrievedChunk(chunk=chunk, similarity_score=float(score)))
            if len(results) >= top_k:
                break
        return results

    # -- persistence -----------------------------------------------------------
    def save(self) -> None:
        faiss.write_index(self._index, str(self.index_dir / "index.faiss"))
        with open(self.index_dir / "chunks.pkl", "wb") as f:
            pickle.dump(self._chunks, f)
        with open(self.index_dir / "meta.json", "w") as f:
            json.dump(
                {
                    "embedder_name": self.embedder.name,
                    "dimensions": self.embedder.dimensions,
                    "pdf_extraction_version": PDF_EXTRACTION_VERSION,
                },
                f,
            )
        if isinstance(self.embedder, TfidfLsaEmbedder) and self.embedder._fitted:
            # The TF-IDF/LSA embedder's fitted vectorizer+SVD are
            # corpus-dependent state, unlike a neural embedder's fixed
            # pretrained weights -- without persisting and restoring this,
            # a fresh process would have an unfitted embedder that can't
            # correctly encode a query against the saved index (see the
            # RuntimeError in `TfidfLsaEmbedder.encode`).
            with open(self.index_dir / "embedder_state.pkl", "wb") as f:
                pickle.dump(self.embedder.get_state(), f)
        logger.info("Persisted vector store: %d chunks", self.num_chunks)

    def load(self) -> bool:
        index_path = self.index_dir / "index.faiss"
        chunks_path = self.index_dir / "chunks.pkl"
        if not (index_path.exists() and chunks_path.exists()):
            return False
        meta_path = self.index_dir / "meta.json"
        if meta_path.exists():
            with open(meta_path) as f:
                metadata = json.load(f)
            if metadata.get("pdf_extraction_version") != PDF_EXTRACTION_VERSION:
                logger.info("Ignoring vector store built with an older PDF extractor.")
                return False
        self._index = faiss.read_index(str(index_path))
        with open(chunks_path, "rb") as f:
            self._chunks = pickle.load(f)

        embedder_state_path = self.index_dir / "embedder_state.pkl"
        if isinstance(self.embedder, TfidfLsaEmbedder) and embedder_state_path.exists():
            with open(embedder_state_path, "rb") as f:
                self.embedder.load_state(pickle.load(f))

        logger.info("Loaded vector store: %d chunks", self.num_chunks)
        return True
