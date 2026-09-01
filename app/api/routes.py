"""
HTTP route definitions.

Every route is a thin adapter: parse/validate the HTTP request into a
Pydantic model (mostly done automatically by FastAPI), call exactly one
`RagService` method, and serialize the typed result back out. No
business logic lives here.
"""
from __future__ import annotations

import json
import logging

from app.utils import make_snippet
from fastapi import APIRouter, Depends, File, Request, UploadFile
from fastapi.responses import StreamingResponse

from app.generation.groundedness import check_groundedness
from app.generation.llm import SYSTEM_PROMPT, build_user_prompt
from app.retrieval.query_rewrite import rewrite_query
from app.schemas import (
    DeleteDocumentResponse,
    DocumentListResponse,
    GroundednessLabel,
    HealthResponse,
    IngestResponse,
    QueryRequest,
    QueryResponse,
)
from app.service import RagService

logger = logging.getLogger(__name__)
router = APIRouter()


def get_service(request: Request) -> RagService:
    return request.app.state.service


@router.get("/health", response_model=HealthResponse, tags=["meta"])
async def health(service: RagService = Depends(get_service)) -> HealthResponse:
    return service.health()


@router.post("/ingest", response_model=IngestResponse, tags=["documents"])
async def ingest(
    files: list[UploadFile] = File(..., description="One or more .pdf, .txt, or .md files"),
    service: RagService = Depends(get_service),
) -> IngestResponse:
    payload = [(f.filename, await f.read()) for f in files]
    return service.ingest_files(payload)


@router.get("/documents", response_model=DocumentListResponse, tags=["documents"])
async def list_documents(service: RagService = Depends(get_service)) -> DocumentListResponse:
    return service.list_documents()


@router.delete("/documents/{doc_id}", response_model=DeleteDocumentResponse, tags=["documents"])
async def delete_document(
    doc_id: str, service: RagService = Depends(get_service)
) -> DeleteDocumentResponse:
    return service.delete_document(doc_id)


@router.post("/query", response_model=QueryResponse, tags=["query"])
async def query(
    request: QueryRequest, service: RagService = Depends(get_service)
) -> QueryResponse:
    """Full agentic pipeline: query rewrite -> retrieve -> rerank -> generate
    -> groundedness check, with an automatic bounded retry if the first
    pass is poorly grounded. Returns the complete answer in one response.
    """
    return service.query(request.question, request.doc_ids, request.top_k)


@router.post("/query/stream", tags=["query"])
async def query_stream(request: QueryRequest, service: RagService = Depends(get_service)):
    """Streaming variant for responsive UIs: retrieves and reranks context
    up front (not streamed, since it's fast and needed before generation
    can start), then streams the LLM's answer token-by-token over
    Server-Sent Events. A final `done` event carries citations and the
    groundedness verdict, computed once the full answer text is available.

    This endpoint intentionally does not run the retry loop from the
    `/query` workflow -- retrying would require discarding and restarting
    an in-flight stream, which is a poor UX. Callers that need maximum
    groundedness (at the cost of latency) should use `/query` instead.
    """

    async def event_generator():
        rewritten = rewrite_query(request.question, service.llm)
        top_k = request.top_k or service.settings.retrieval_top_k
        retrieved = service.vector_store.search(rewritten, top_k=top_k, doc_ids=request.doc_ids)
        reranked = service.reranker.rerank(
            rewritten, retrieved, top_n=service.settings.rerank_top_k
        )

        yield _sse(
            "meta",
            {
                "rewritten_question": rewritten,
                "num_context_chunks": len(reranked),
                "embedding_backend": service.embedder.name,
                "llm_backend": service.llm.name,
            },
        )

        context_blocks = [
            f"[{i+1}] (source: {rc.chunk.filename}"
            + (f", page {rc.chunk.page_number}" if rc.chunk.page_number else "")
            + f")\n{rc.chunk.text}"
            for i, rc in enumerate(reranked)
        ]
        prompt = build_user_prompt(request.question, context_blocks)

        full_answer = []
        for token in service.llm.stream(SYSTEM_PROMPT, prompt):
            full_answer.append(token)
            yield _sse("token", {"text": token})

        answer_text = "".join(full_answer)
        groundedness = check_groundedness(
            answer_text, [rc.chunk.text for rc in reranked], service.settings
        )
        citations = [
            {
                "chunk_id": rc.chunk.chunk_id,
                "filename": rc.chunk.filename,
                "page_number": rc.chunk.page_number,
                "snippet": make_snippet(rc.chunk.text),
                "score": round(rc.display_score, 4),
            }
            for rc in reranked
        ]
        yield _sse(
            "done",
            {
                "answer": answer_text,
                "citations": citations,
                "groundedness": {
                    "label": groundedness.label.value,
                    "score": groundedness.score,
                    "unsupported_sentences": groundedness.unsupported_sentences,
                },
            },
        )

    return StreamingResponse(event_generator(), media_type="text/event-stream")


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"
