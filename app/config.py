"""
Centralized, typed application configuration.

Everything that could plausibly change between environments (local dev,
Docker, CI, production) is read from environment variables via
pydantic-settings, with sane defaults so the system runs out of the box
with zero configuration (using offline fallbacks for embeddings and
generation). This is what lets the same codebase run:
  - fully offline (TF-IDF embeddings + extractive answering), or
  - with real neural embeddings (sentence-transformers), or
  - with a hosted LLM (Groq / Gemini) for generation.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Service metadata -------------------------------------------------
    app_name: str = "RAG Assistant"
    api_v1_prefix: str = "/api/v1"

    # --- Storage ------------------------------------------------------------
    data_dir: Path = BASE_DIR / "data"
    index_dir: Path = BASE_DIR / "app" / "store"
    upload_dir: Path = BASE_DIR / "data" / "uploads"

    # --- Chunking -------------------------------------------------------
    chunk_size_tokens: int = 350
    chunk_overlap_tokens: int = 60
    min_chunk_tokens: int = 40

    # --- Embeddings -------------------------------------------------------
    # "auto" tries sentence-transformers first and silently falls back to
    # a TF-IDF + LSA embedder if the model can't be downloaded/loaded
    # (e.g. no internet access). This keeps the system runnable anywhere.
    embedding_backend: Literal["auto", "sentence-transformers", "tfidf"] = "auto"
    sentence_transformer_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    tfidf_dimensions: int = 256

    # --- Retrieval ----------------------------------------------------------
    retrieval_top_k: int = 8
    rerank_top_k: int = 4
    use_cross_encoder_reranker: bool = True
    cross_encoder_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"

    # --- Query rewriting / agentic loop -------------------------------------
    enable_query_rewrite: bool = True
    max_retrieval_retries: int = 1
    groundedness_retry_threshold: float = 0.35

    # --- Generation / LLM ----------------------------------------------------
    # "auto" prefers Groq, then Gemini, then falls back to a fully offline
    # extractive answerer if no API key is configured.
    llm_backend: Literal["auto", "groq", "gemini", "extractive"] = "auto"
    groq_api_key: str | None = Field(default=None, alias="GROQ_API_KEY")
    groq_model: str = "openai/gpt-oss-20b"
    gemini_api_key: str | None = Field(default=None, alias="GEMINI_API_KEY")
    gemini_model: str = "gemini-3.6-flash"
    llm_temperature: float = 0.1
    llm_max_tokens: int = 1000

    # --- Groundedness ---------------------------------------------------
    groundedness_min_overlap: float = 0.20

    # --- CORS ---------------------------------------------------------------
    allowed_origins: list[str] = ["*"]

    def ensure_dirs(self) -> None:
        for d in (self.data_dir, self.index_dir, self.upload_dir):
            d.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings
