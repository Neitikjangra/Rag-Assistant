# RAG Assistant

A production-style Retrieval-Augmented Generation system for grounded
Q&A over PDF, TXT, and Markdown documents — built with **FastAPI**,
**Streamlit**, **Pydantic**, **LangGraph**, **FAISS**, and **Docker**.

For the *why* behind every design decision — chunking strategy, why
LangGraph, how retrieval quality is improved, how hallucinations are
reduced, trade-offs and known limitations — see **[ARCHITECTURE.md](ARCHITECTURE.md)**.
This file covers *how to run it*.

## What's inside

| Requirement | Where |
|---|---|
| Multi-format document ingestion | `app/ingestion/loaders.py` (PDF, TXT, MD) |
| Parsing and preprocessing | `app/ingestion/loaders.py` |
| Chunking strategy | `app/ingestion/chunking.py` (recursive, token-budgeted, overlapping) |
| Embedding generation | `app/embeddings/embedder.py` (neural + offline fallback) |
| Vector indexing and search | `app/retrieval/vector_store.py` (FAISS) |
| Document-scoped retrieval | `VectorStore.search(..., doc_ids=...)` |
| Grounded answer generation | `app/generation/llm.py` |
| Context display / citation support | `QueryResponse.citations`, Streamlit UI |
| Query rewriting / refinement | `app/retrieval/query_rewrite.py` |
| Reranking | `app/retrieval/reranker.py` (cross-encoder + lexical fallback) |
| Validation using typed schemas | `app/schemas.py` (Pydantic, everywhere) |
| Streaming / responsive delivery | `POST /query/stream` (Server-Sent Events) |
| Clean API / app structure | `app/api/`, `app/service.py` (composition root) |
| Containerized setup | `Dockerfile`, `Dockerfile.streamlit`, `docker-compose.yml` |
| Agentic / multi-step workflow | `app/workflow/graph.py` (LangGraph, with a bounded retry loop) |
| Groundedness / confidence indicators | `app/generation/groundedness.py` |

## Quickstart (Docker — recommended)

```bash
cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
# Optionally edit .env to add GROQ_API_KEY or GEMINI_API_KEY for
# real generative answers. It runs perfectly well with neither, using
# fully offline fallbacks (see ARCHITECTURE.md).

docker compose up --build
```

- API: http://localhost:8000/docs (interactive OpenAPI/Swagger UI)
- Chat UI: http://localhost:8501

## Quickstart (local, no Docker)

**macOS / Linux (bash/zsh):**

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Terminal 1: API
uvicorn app.api.main:app --reload --port 8000

# Terminal 2: frontend (activate the venv again in this new terminal first)
streamlit run frontend/streamlit_app.py
```

**Windows (PowerShell):** run each line separately — PowerShell (5.1, the
version built into Windows) doesn't support `&&` as a statement
separator the way bash does, and venv activation uses a different path
and script than on macOS/Linux.

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Terminal 1: API
uvicorn app.api.main:app --reload --port 8000

# Terminal 2: frontend (activate the venv again in this new terminal first)
.venv\Scripts\Activate.ps1
streamlit run frontend/streamlit_app.py
```

If `Activate.ps1` fails with a message about execution policies (a
default Windows restriction, not specific to this project), run this
once in that PowerShell window, then retry activation:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

Sample documents are provided in `data/sample_docs/` — upload them via
the Streamlit sidebar (or `POST /api/v1/ingest`) to try it immediately.

## Configuration

Everything is controlled by environment variables (see `.env.example`
for the full list with explanations). The most important ones:

| Variable | Default | Effect |
|---|---|---|
| `EMBEDDING_BACKEND` | `auto` | `auto` \| `sentence-transformers` \| `tfidf` |
| `LLM_BACKEND` | `auto` | `auto` \| `groq` \| `gemini` \| `extractive` |
| `GROQ_API_KEY` | *(unset)* | Enables Groq-hosted (Llama / GPT-OSS) generated answers |
| `GEMINI_API_KEY` | *(unset)* | Enables Google Gemini-generated answers |
| `USE_CROSS_ENCODER_RERANKER` | `true` | Neural reranking vs. lexical heuristic |

With no API keys and no internet access to download models, the system
**still runs completely**, using an offline TF-IDF/LSA embedder, a
lexical heuristic reranker, and an extractive (copy-from-source)
answerer. This is by design — see [ARCHITECTURE.md](ARCHITECTURE.md#offline-first-fallback-design)
for why, and what quality trade-off that implies.

## API reference

Full interactive docs at `/docs` once running. Summary:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | Service + backend status |
| `POST` | `/api/v1/ingest` | Upload one or more `.pdf`/`.txt`/`.md` files (multipart) |
| `GET` | `/api/v1/documents` | List ingested documents |
| `DELETE` | `/api/v1/documents/{doc_id}` | Remove a document and its chunks |
| `POST` | `/api/v1/query` | Ask a question; full agentic pipeline with retry |
| `POST` | `/api/v1/query/stream` | Same, but streams the answer as SSE |

Example:

```bash
curl -X POST http://localhost:8000/api/v1/ingest \
  -F "files=@data/sample_docs/benefits.txt" \
  -F "files=@data/sample_docs/policies.md" \
  -F "files=@data/sample_docs/onboarding.pdf"

curl -X POST http://localhost:8000/api/v1/query \
  -H "Content-Type: application/json" \
  -d '{"question": "How many vacation days do employees get?"}'
```

## Running the tests

```bash
pip install -r requirements.txt
pytest tests/ -v
```

The entire test suite (47 tests) runs **fully offline** — no API keys,
no internet access, no model downloads — by forcing the TF-IDF/lexical/
extractive fallback backends. This was deliberate: it's what let this
exact project be built and verified end-to-end in a network-restricted
environment, and it's what makes the suite reliable in CI.

```
tests/test_chunking.py           # chunking strategy, incl. edge cases
tests/test_loaders.py            # PDF/TXT/MD parsing
tests/test_embeddings.py         # TF-IDF/LSA embedder correctness + persistence
tests/test_vector_store.py       # FAISS add/search/delete/persistence
tests/test_groundedness.py       # hallucination detection
tests/test_retrieval_helpers.py  # reranking, query rewriting
tests/test_api.py                # full FastAPI integration tests
```

## Project layout

```
app/
  config.py            # typed settings (env-var driven)
  schemas.py            # Pydantic models used everywhere
  service.py            # composition root: wires everything together
  ingestion/
    loaders.py           # PDF / TXT / Markdown -> plain text
    chunking.py           # recursive, token-budgeted, overlapping chunker
  embeddings/
    embedder.py           # neural (sentence-transformers) + offline (TF-IDF/LSA)
  retrieval/
    vector_store.py       # FAISS index + persistence + doc-scoped search
    reranker.py            # cross-encoder + lexical heuristic fallback
    query_rewrite.py       # LLM-based + heuristic query rewriting
  generation/
    llm.py                 # Groq / Gemini / offline extractive backends
    groundedness.py         # hallucination / groundedness checking
  workflow/
    graph.py                # LangGraph agentic pipeline
  api/
    main.py                  # FastAPI app, lifespan, error handlers
    routes.py                 # HTTP endpoints (thin adapters over service.py)
frontend/
  streamlit_app.py       # chat UI: upload, ask, see citations + groundedness
tests/                   # pytest suite (see above)
data/sample_docs/        # sample files to try the system immediately
Dockerfile               # backend image
Dockerfile.streamlit     # frontend image
docker-compose.yml       # orchestrates both, with a persistent index volume
```

## Troubleshooting

**`pip install` tries to compile `numpy` from source and fails (Windows,
usually mentioning `meson`/`ninja`/`cl.exe`).** This happens when your
Python version is newer than the `numpy` build pip picked has a
pre-built wheel for, so pip falls back to compiling it — which then
depends on your local MSVC toolchain and can fail in ways unrelated to
this project. `requirements.txt` already uses a broad `numpy` range for
this reason; make sure you're installing from an up-to-date copy of it
(`pip install -r requirements.txt` after re-downloading/re-pulling the
project) rather than a cached `requirements.txt` from before this note
was added. If it still tries to build from source, upgrade pip first
(`python -m pip install --upgrade pip`) — older pip versions are worse
at picking compatible wheels — then retry.

**`ModuleNotFoundError` for a package that's clearly in `requirements.txt`
(e.g. `sklearn`).** This almost always means an earlier package in the
same `pip install -r requirements.txt` run failed (see above), which
aborts the install before reaching later packages in the file. Check
your terminal output for the *first* error, not just the last one — and
make sure you're running the app from the same virtual environment you
installed into (easy to lose track of when multiple terminals or tools
are involved).

## Known limitations

- **Docker builds were not executed in the environment this project was
  authored in** (no Docker daemon, no internet access to a container
  registry). Both Dockerfiles were written and carefully reviewed for
  correctness (multi-stage builds, correct user/permission handling,
  healthchecks) but should be build-tested in a normal environment
  before production use: `docker compose up --build`.
- The offline TF-IDF/LSA embedder and extractive answerer are
  functional, fully tested fallbacks — not a substitute for real
  neural embeddings and an LLM. See [ARCHITECTURE.md](ARCHITECTURE.md#offline-first-fallback-design)
  for the reasoning and the quality trade-off this implies.
- Scanned/image-only PDFs aren't supported (no OCR) — `loaders.py`
  raises a clear error in that case rather than silently returning
  nothing.
- Switching `EMBEDDING_BACKEND` after an index already exists on disk
  requires clearing `app/store/` and re-ingesting, since chunk vectors
  from different backends aren't compatible with each other.
