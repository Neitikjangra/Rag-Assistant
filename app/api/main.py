"""
FastAPI application entrypoint.

Keeps HTTP concerns (CORS, lifecycle, exception -> status-code mapping,
OpenAPI metadata) separate from business logic, which lives entirely in
`app.service.RagService`. The service is constructed once at startup
(via a lifespan context manager, the modern replacement for the
deprecated `@app.on_event` hooks) and attached to `app.state`, so the
potentially slow embedding-model load happens exactly once per process,
not per request.
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.config import get_settings
from app.ingestion.loaders import UnsupportedFileTypeError
from app.schemas import ErrorResponse
from app.service import IngestionError, RagService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    logger.info("Starting %s ...", settings.app_name)
    app.state.service = RagService(settings)
    logger.info(
        "Ready. embedding_backend=%s llm_backend=%s documents=%d chunks=%d",
        app.state.service.embedder.name,
        app.state.service.llm.name,
        len(app.state.service._documents),
        app.state.service.vector_store.num_chunks,
    )
    yield
    logger.info("Shutting down %s.", settings.app_name)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        description=(
            "A production-style Retrieval-Augmented Generation API: multi-format "
            "ingestion, chunking, embeddings, FAISS retrieval, query rewriting, "
            "reranking, grounded generation, and groundedness verification, "
            "orchestrated as a LangGraph agentic workflow."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(router, prefix=settings.api_v1_prefix)

    @app.exception_handler(UnsupportedFileTypeError)
    async def _unsupported_file(_: Request, exc: UnsupportedFileTypeError):
        return JSONResponse(
            status_code=422,
            content=ErrorResponse(detail=str(exc), error_type="unsupported_file_type").model_dump(),
        )

    @app.exception_handler(IngestionError)
    async def _ingestion_error(_: Request, exc: IngestionError):
        return JSONResponse(
            status_code=422,
            content=ErrorResponse(detail=str(exc), error_type="ingestion_error").model_dump(),
        )

    @app.exception_handler(ValueError)
    async def _value_error(_: Request, exc: ValueError):
        return JSONResponse(
            status_code=400,
            content=ErrorResponse(detail=str(exc), error_type="bad_request").model_dump(),
        )

    @app.exception_handler(KeyError)
    async def _key_error(_: Request, exc: KeyError):
        return JSONResponse(
            status_code=404,
            content=ErrorResponse(detail=f"Not found: {exc}", error_type="not_found").model_dump(),
        )

    @app.get("/", tags=["meta"])
    async def root():
        return {"service": settings.app_name, "docs": "/docs", "api_prefix": settings.api_v1_prefix}

    return app


app = create_app()
