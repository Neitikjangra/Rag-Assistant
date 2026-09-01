from pathlib import Path

import pytest

from app.embeddings.embedder import TfidfLsaEmbedder
from app.retrieval.vector_store import VectorStore
from app.schemas import Chunk


def _chunk(doc_id: str, filename: str, text: str, idx: int = 0) -> Chunk:
    return Chunk(doc_id=doc_id, filename=filename, text=text, chunk_index=idx, token_count=len(text.split()))


@pytest.fixture
def sample_chunks() -> list[Chunk]:
    return [
        _chunk("d1", "pets.txt", "Cats and dogs are popular household pets that need regular care."),
        _chunk("d1", "pets.txt", "Dogs require daily walks and lots of exercise to stay healthy.", idx=1),
        _chunk("d2", "space.txt", "The James Webb Space Telescope observes distant galaxies in infrared."),
        _chunk("d2", "space.txt", "Black holes have gravity so strong that not even light can escape.", idx=1),
    ]


def test_add_and_search_returns_relevant_chunks(tmp_path: Path, sample_chunks):
    store = VectorStore(TfidfLsaEmbedder(dimensions=16), tmp_path)
    store.add_chunks(sample_chunks)
    assert store.num_chunks == 4

    results = store.search("How much exercise do dogs need?", top_k=2)
    assert len(results) == 2
    assert all(r.chunk.doc_id == "d1" for r in results)


def test_document_scoped_retrieval_filters_correctly(tmp_path: Path, sample_chunks):
    store = VectorStore(TfidfLsaEmbedder(dimensions=16), tmp_path)
    store.add_chunks(sample_chunks)

    results = store.search("dogs and exercise", top_k=5, doc_ids=["d2"])
    assert all(r.chunk.doc_id == "d2" for r in results)


def test_delete_document_removes_only_its_chunks(tmp_path: Path, sample_chunks):
    store = VectorStore(TfidfLsaEmbedder(dimensions=16), tmp_path)
    store.add_chunks(sample_chunks)
    removed = store.delete_document("d1")
    assert removed == 2
    assert store.num_chunks == 2
    assert store.doc_ids == {"d2"}


def test_delete_document_shrinking_corpus_does_not_crash_faiss(tmp_path: Path, sample_chunks):
    """Regression test: deleting down to a very small remaining corpus can
    shrink the TF-IDF/LSA embedder's output dimensionality; the FAISS
    index must be rebuilt with the *new* dimensionality, not the stale one."""
    store = VectorStore(TfidfLsaEmbedder(dimensions=64), tmp_path)
    store.add_chunks(sample_chunks)
    store.delete_document("d1")  # only 2 chunks (d2) remain -> SVD components shrink
    results = store.search("black holes and gravity", top_k=5)
    assert len(results) == 2


def test_save_and_load_roundtrip_preserves_search_behavior(tmp_path: Path, sample_chunks):
    embedder = TfidfLsaEmbedder(dimensions=16)
    store = VectorStore(embedder, tmp_path)
    store.add_chunks(sample_chunks)
    store.save()

    # Fresh embedder + fresh store simulate a brand-new process.
    fresh_embedder = TfidfLsaEmbedder(dimensions=16)
    fresh_store = VectorStore(fresh_embedder, tmp_path)
    loaded = fresh_store.load()

    assert loaded is True
    assert fresh_store.num_chunks == 4
    # The critical regression check: querying immediately after a fresh
    # load must not crash (embedder state, not just the FAISS index and
    # chunks, must have been restored).
    results = fresh_store.search("dogs need exercise", top_k=2)
    assert len(results) == 2


def test_load_returns_false_when_nothing_persisted(tmp_path: Path):
    store = VectorStore(TfidfLsaEmbedder(dimensions=16), tmp_path)
    assert store.load() is False


def test_search_on_empty_store_returns_empty_list(tmp_path: Path):
    store = VectorStore(TfidfLsaEmbedder(dimensions=16), tmp_path)
    assert store.search("anything", top_k=5) == []
