"""
Application service layer.

`RagService` is the single object that owns all the stateful pieces of
the system -- the embedder, the FAISS-backed vector store, the reranker,
the LLM client, and the compiled LangGraph workflow -- and exposes the
handful of high-level operations the API routes need (ingest, query,
list/delete documents, health). Keeping this assembly in one place (an
application-composition-root pattern) means `api/routes.py` stays thin
and purely HTTP-concerned, while this module stays free of any HTTP
concepts and is trivially reusable from a CLI, tests, or the Streamlit
app calling it directly.

The service is created once per process (see `api/main.py`) and reused
across requests, so the (potentially slow) embedding model and index are
only loaded once.
"""
from __future__ import annotations

import logging
from pathlib import Path

from app.config import Settings, get_settings
from app.embeddings.embedder import get_embedder
from app.generation.llm import get_llm_client
from app.ingestion.chunking import chunk_pages
from app.ingestion.loaders import checksum_bytes, infer_doc_type, load_document
from app.retrieval.reranker import Reranker
from app.retrieval.vector_store import VectorStore
from app.schemas import (
    DeleteDocumentResponse,
    DocumentListResponse,
    DocumentMetadata,
    HealthResponse,
    IngestResponse,
    QueryResponse,
)
from app.workflow.graph import RagWorkflow

logger = logging.getLogger(__name__)


class IngestionError(ValueError):
    """Raised when a specific uploaded file can't be processed; the API
    layer maps this to a 422 with a descriptive per-file message."""


class RagService:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()
        self.embedder = get_embedder(self.settings)
        self.vector_store = VectorStore(self.embedder, self.settings.index_dir)
        self.vector_store.load()  # resume from a prior run if an index is persisted
        self.reranker = Reranker(self.settings)
        self.llm = get_llm_client(self.settings)
        self.workflow = RagWorkflow(self.settings, self.vector_store, self.reranker, self.llm)
        self._documents: dict[str, DocumentMetadata] = self._rebuild_document_index()

    def _rebuild_document_index(self) -> dict[str, DocumentMetadata]:
        """Reconstruct document-level metadata from persisted chunks on startup."""
        docs: dict[str, DocumentMetadata] = {}
        for chunk in self.vector_store._chunks:  # internal, but same-package reuse
            if chunk.doc_id not in docs:
                docs[chunk.doc_id] = DocumentMetadata(
                    doc_id=chunk.doc_id,
                    filename=chunk.filename,
                    doc_type=infer_doc_type(chunk.filename),
                    checksum="unknown",
                    num_chunks=0,
                )
            docs[chunk.doc_id].num_chunks += 1
        return docs

    # -- ingestion -------------------------------------------------------------
    def ingest_files(self, files: list[tuple[str, bytes]]) -> IngestResponse:
        """`files` is a list of (filename, raw_bytes) pairs, e.g. from
        FastAPI's `UploadFile`s already read into memory."""
        new_docs: list[DocumentMetadata] = []
        all_new_chunks = []

        for filename, raw_bytes in files:
            doc_type = infer_doc_type(filename)  # raises UnsupportedFileTypeError -> 422
            checksum = checksum_bytes(raw_bytes)

            tmp_path = self.settings.upload_dir / filename
            tmp_path.write_bytes(raw_bytes)
            try:
                pages = load_document(tmp_path, doc_type)
            except Exception as exc:  # noqa: BLE001
                raise IngestionError(f"{filename}: {exc}") from exc

            doc_id = checksum  # deterministic id -> re-uploading the same file is idempotent
            if doc_id in self._documents:
                logger.info("Skipping re-ingestion of already-indexed file '%s'.", filename)
                continue

            chunks = chunk_pages(pages, doc_id=doc_id, filename=filename, settings=self.settings)
            metadata = DocumentMetadata(
                doc_id=doc_id,
                filename=filename,
                doc_type=doc_type,
                num_pages=len(pages) if doc_type.value == "pdf" else None,
                num_chunks=len(chunks),
                checksum=checksum,
            )
            new_docs.append(metadata)
            all_new_chunks.extend(chunks)
            self._documents[doc_id] = metadata

        if all_new_chunks:
            self.vector_store.add_chunks(all_new_chunks)
            self.vector_store.save()

        return IngestResponse(
            documents=new_docs,
            total_chunks_indexed=len(all_new_chunks),
            embedding_backend=self.embedder.name,
        )

    # -- query -----------------------------------------------------------------
    def query(self, question: str, doc_ids: list[str] | None, top_k: int | None) -> QueryResponse:
        if doc_ids:
            unknown = set(doc_ids) - set(self._documents.keys())
            if unknown:
                raise ValueError(f"Unknown doc_ids: {sorted(unknown)}")
        return self.workflow.run(question, doc_ids, top_k)

    # -- document management --------------------------------------------------
    def list_documents(self) -> DocumentListResponse:
        docs = list(self._documents.values())
        return DocumentListResponse(documents=docs, total_chunks=self.vector_store.num_chunks)

    def delete_document(self, doc_id: str) -> DeleteDocumentResponse:
        if doc_id not in self._documents:
            raise KeyError(doc_id)
        removed = self.vector_store.delete_document(doc_id)
        del self._documents[doc_id]
        self.vector_store.save()
        return DeleteDocumentResponse(
            doc_id=doc_id, deleted=removed > 0, remaining_documents=len(self._documents)
        )

    # -- health ------------------------------------------------------------
    def health(self) -> HealthResponse:
        return HealthResponse(
            status="ok",
            embedding_backend=self.embedder.name,
            llm_backend=self.llm.name,
            documents_indexed=len(self._documents),
            chunks_indexed=self.vector_store.num_chunks,
        )
