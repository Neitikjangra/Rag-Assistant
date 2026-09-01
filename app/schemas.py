"""
Typed data contracts for the whole application.

Every boundary in the system -- API request/response, workflow state,
retrieval results, generation output -- is expressed as a Pydantic model.
This gives us validation "for free" at every hop (bad requests are
rejected before they reach business logic), self-documenting OpenAPI
schemas, and a single source of truth for what a "chunk", a "citation",
or an "answer" actually looks like.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field, field_validator


def _new_id() -> str:
    return uuid.uuid4().hex[:12]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Documents & chunks
# ---------------------------------------------------------------------------
class DocumentType(str, Enum):
    pdf = "pdf"
    txt = "txt"
    md = "md"


class DocumentMetadata(BaseModel):
    doc_id: str = Field(default_factory=_new_id)
    filename: str
    doc_type: DocumentType
    num_pages: int | None = None
    num_chunks: int = 0
    ingested_at: datetime = Field(default_factory=_utcnow)
    checksum: str


class Chunk(BaseModel):
    chunk_id: str = Field(default_factory=_new_id)
    doc_id: str
    filename: str
    text: str
    chunk_index: int
    page_number: int | None = None
    token_count: int

    @field_validator("text")
    @classmethod
    def _non_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("chunk text must not be empty")
        return v


# ---------------------------------------------------------------------------
# Ingestion API
# ---------------------------------------------------------------------------
class IngestResponse(BaseModel):
    documents: list[DocumentMetadata]
    total_chunks_indexed: int
    embedding_backend: str


class DocumentListResponse(BaseModel):
    documents: list[DocumentMetadata]
    total_chunks: int


class DeleteDocumentResponse(BaseModel):
    doc_id: str
    deleted: bool
    remaining_documents: int


# ---------------------------------------------------------------------------
# Retrieval
# ---------------------------------------------------------------------------
class RetrievedChunk(BaseModel):
    chunk: Chunk
    similarity_score: float
    rerank_score: float | None = None

    @property
    def display_score(self) -> float:
        return self.rerank_score if self.rerank_score is not None else self.similarity_score


class Citation(BaseModel):
    """A user-facing, minimal view of a retrieved chunk used to justify an answer."""

    chunk_id: str
    filename: str
    page_number: int | None = None
    snippet: str
    score: float


# ---------------------------------------------------------------------------
# Query / answer API
# ---------------------------------------------------------------------------
class QueryRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=2000)
    doc_ids: list[str] | None = Field(
        default=None,
        description="Restrict retrieval to these document IDs (document-scoped retrieval). "
        "If omitted, searches across the full corpus.",
    )
    top_k: int | None = Field(default=None, ge=1, le=20)
    stream: bool = False

    @field_validator("question")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("question must not be blank")
        return v


class GroundednessLabel(str, Enum):
    grounded = "grounded"
    partially_grounded = "partially_grounded"
    ungrounded = "ungrounded"


class GroundednessResult(BaseModel):
    label: GroundednessLabel
    score: float = Field(ge=0.0, le=1.0)
    unsupported_sentences: list[str] = Field(default_factory=list)


class QueryResponse(BaseModel):
    answer: str
    original_question: str
    rewritten_question: str | None = None
    citations: list[Citation]
    groundedness: GroundednessResult
    retrieval_attempts: int
    embedding_backend: str
    llm_backend: str
    latency_ms: float


class HealthResponse(BaseModel):
    status: str
    embedding_backend: str
    llm_backend: str
    documents_indexed: int
    chunks_indexed: int


class ErrorResponse(BaseModel):
    detail: str
    error_type: str | None = None


# ---------------------------------------------------------------------------
# Internal LangGraph workflow state
# ---------------------------------------------------------------------------
class WorkflowState(BaseModel):
    """Mutable state threaded through every node of the LangGraph pipeline."""

    model_config = {"arbitrary_types_allowed": True}

    original_question: str
    doc_ids: list[str] | None = None
    top_k: int = 8

    rewritten_question: str | None = None
    retrieved: list[RetrievedChunk] = Field(default_factory=list)
    reranked: list[RetrievedChunk] = Field(default_factory=list)

    answer: str | None = None
    groundedness: GroundednessResult | None = None

    retrieval_attempts: int = 0
    trace: list[dict[str, Any]] = Field(default_factory=list)

    def log(self, node: str, **details: Any) -> None:
        self.trace.append({"node": node, **details})
