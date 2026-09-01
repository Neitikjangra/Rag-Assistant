"""
Shared pytest fixtures.

All tests run against the offline backends (TF-IDF/LSA embeddings,
lexical heuristic reranking, extractive-fallback generation) so the
suite has zero network dependency and zero API-key requirement -- it
runs the same way in this sandbox, in CI, or on a contributor's laptop
with no setup. Each test gets a fresh temp directory for the vector
index so tests never interfere with each other or with a real dev index.
"""
from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from app.config import Settings

FIXTURES_DIR = Path(__file__).parent / "fixtures"


@pytest.fixture
def offline_settings(tmp_path: Path) -> Settings:
    return Settings(
        embedding_backend="tfidf",
        tfidf_dimensions=64,
        use_cross_encoder_reranker=False,
        llm_backend="extractive",
        index_dir=tmp_path / "index",
        upload_dir=tmp_path / "uploads",
        data_dir=tmp_path / "data",
        chunk_size_tokens=120,
        chunk_overlap_tokens=20,
        min_chunk_tokens=10,
    )


@pytest.fixture
def app_client(offline_settings, monkeypatch):
    """A TestClient wired to a fresh, isolated, fully-offline RagService."""
    from fastapi.testclient import TestClient

    from app.config import get_settings
    import app.api.main as main_module

    get_settings.cache_clear()
    monkeypatch.setenv("EMBEDDING_BACKEND", "tfidf")
    monkeypatch.setenv("USE_CROSS_ENCODER_RERANKER", "false")
    monkeypatch.setenv("LLM_BACKEND", "extractive")
    monkeypatch.setenv("INDEX_DIR", str(offline_settings.index_dir))
    monkeypatch.setenv("UPLOAD_DIR", str(offline_settings.upload_dir))
    monkeypatch.setenv("DATA_DIR", str(offline_settings.data_dir))
    monkeypatch.setenv("TFIDF_DIMENSIONS", "64")

    app = main_module.create_app()
    with TestClient(app) as client:
        yield client
    get_settings.cache_clear()


def fixture_bytes(name: str) -> bytes:
    return (FIXTURES_DIR / name).read_bytes()
