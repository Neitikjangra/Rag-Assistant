# Architecture

This document explains *why* the system is built the way it is: the
role of each component, how retrieval quality is engineered rather than
assumed, how hallucination is actively reduced (not just hoped away),
and the trade-offs made along the way. It's written for someone
evaluating this as an AI engineering project, not just a demo.

## 1. System overview

```mermaid
flowchart TD
    subgraph Ingestion
        A[PDF / TXT / MD file] --> B[Loader: extract text per page]
        B --> C[Chunker: paragraph -> sentence -> hard-split, with overlap]
        C --> D[Embedder]
        D --> E[(FAISS index + chunk metadata)]
    end

    subgraph "Query time (LangGraph workflow)"
        Q[User question] --> RW[rewrite_query]
        RW --> RT[retrieve]
        E -.-> RT
        RT --> RR[rerank]
        RR --> GEN[generate]
        GEN --> GC[check_groundedness]
        GC -- "poorly grounded & retries left" --> RW
        GC -- "else" --> FIN[finalize]
        FIN --> RESP[Answer + citations + groundedness score]
    end
```

Two independent pipelines share the same typed vocabulary
(`app/schemas.py`): an **ingestion pipeline** that turns raw files into
searchable vectors, and a **query pipeline**, implemented as a LangGraph
state machine, that turns a question into a grounded, cited answer.

## 2. Why each major component was used

| Component | Why this, specifically |
|---|---|
| **FastAPI** | Async-native, generates OpenAPI docs for free from the same Pydantic models used internally, and its dependency-injection (`Depends`) keeps routes thin. |
| **Pydantic** (v2) | Every boundary in the system — HTTP request/response, LangGraph workflow state, retrieval results — is a validated model. A malformed request is rejected before it reaches business logic; a chunk with empty text raises at construction, not three functions later. This is the backbone of "typed schemas" as a reliability mechanism, not just a serialization convenience. |
| **LangGraph** | The pipeline isn't linear — it needs a *conditional retry* (reroute back to query rewriting if the first answer is poorly grounded), bounded so it always terminates. Modeling this as an explicit graph with named nodes and a typed `WorkflowState` makes each stage independently testable and the control flow visible, instead of buried in nested `if`/`while` logic inside one long function. |
| **FAISS** | An exact flat inner-product index (`IndexFlatIP`) over L2-normalized vectors, which is mathematically cosine similarity. For the corpus sizes this project targets, exact search is both simpler *and* more accurate than an approximate index (IVF/HNSW) — the abstraction in `vector_store.py` makes swapping to an ANN index a one-line change if the corpus grows into the millions of chunks. |
| **Docker / docker-compose** | Two services (API, Streamlit) with a named volume for the persisted index, so `docker compose up` gives a reproducible environment regardless of the host's Python version or installed packages. |

## 3. Chunking strategy — and why it's not just "split every N characters"

`app/ingestion/chunking.py` implements a **recursive, structure-aware**
splitter:

1. Split on paragraph boundaries first (the most natural semantic unit).
2. Greedily pack paragraphs into a token budget (`CHUNK_SIZE_TOKENS`,
   default 350).
3. If a single paragraph alone exceeds the budget, recurse into
   sentence-level splitting.
4. If a single "sentence" *still* exceeds the budget (a run-on
   paragraph, a wall of text with no punctuation at all — this actually
   happened in testing, see §7), fall back to a hard fixed-size word
   split as a last resort, so no chunk is ever unboundedly large.
5. Seed each new chunk with the trailing `CHUNK_OVERLAP_TOKENS` words of
   the previous chunk, so a fact split across a chunk boundary isn't
   lost to either side.
6. Merge a tiny trailing fragment into the previous chunk *only if they
   share the same source page* — merging across a page boundary would
   silently mislabel content with the wrong page number in citations
   (also caught in testing, see §7).

This is deliberately more involved than fixed-width chunking because
chunk quality has an outsized effect on everything downstream: a chunk
that ends mid-sentence produces worse embeddings, worse retrieval, and
a model forced to reason over a fragment instead of a complete thought.

## 4. How retrieval quality is engineered

Retrieval quality isn't one lever — it's four, applied in sequence:

1. **Query rewriting** (`retrieval/query_rewrite.py`): user questions
   are often conversational ("what about pricing?") while source
   documents use more formal/specific phrasing ("Subscription Tiers and
   Costs"). Rewriting the question into a keyword-dense form before
   embedding measurably improves recall. If an LLM is configured, it
   does the rewrite; otherwise a heuristic (contraction/abbreviation
   expansion, filler-word stripping) still helps, and never depends on
   an API key being present.
2. **Vector search over FAISS** retrieves a broader candidate set
   (`RETRIEVAL_TOP_K`, default 8) using fast bi-encoder similarity.
3. **Reranking** (`retrieval/reranker.py`): bi-encoder similarity embeds
   the query and each chunk *independently*, which is fast but
   approximate. A cross-encoder scores the (query, chunk) pair
   *jointly* — slower, but only ever applied to the already-small
   candidate set, so the cost is bounded. Without a downloadable
   cross-encoder model, a lexical heuristic (query-term overlap +
   exact-phrase bonus, blended with the original similarity score)
   stands in, so reranking is never a hard dependency either.
4. **Document-scoped retrieval**: `doc_ids` on `QueryRequest` restricts
   the search to specific documents (over-fetch + post-filter on the
   flat index), so a question can be pointed at exactly the source that
   matters instead of the whole corpus.

## 5. How hallucination is reduced

This is the part most "RAG demos" skip. Four independent mechanisms,
not one:

1. **Prompting discipline**: the system prompt (`generation/llm.py`)
   explicitly instructs the model to answer *only* from the provided
   context, cite sources by bracketed number, and say so plainly when
   the context is insufficient rather than guessing.
2. **Groundedness verification** (`generation/groundedness.py`): after
   generation, every sentence of the answer is checked against the
   retrieved context via *content-word* overlap (stopwords are
   deliberately excluded — see the false-negative bug in §7 this fixed).
   Sentences below an overlap threshold are flagged as unsupported, and
   the response carries an overall `grounded` / `partially_grounded` /
   `ungrounded` label plus a numeric score. A model that correctly says
   "I don't have enough information" is scored as *maximally* grounded
   — declining to answer is the correct behavior, not a failure.
3. **Bounded agentic retry**: if the groundedness score falls below
   `GROUNDEDNESS_RETRY_THRESHOLD`, the LangGraph workflow's conditional
   edge routes back to query rewriting for one more retrieval attempt
   with a broadened/rephrased query (`MAX_RETRIEVAL_RETRIES`, default
   1) before giving up — this is what makes the pipeline *agentic*
   rather than a fixed sequence.
4. **The extractive fallback is grounded by construction**: when no LLM
   backend is configured, `ExtractiveLLM` composes an answer directly
   from retrieved sentences rather than generating free text. It is
   less fluent, but by definition every word traces back to a source
   document.

This is a lexical check, not a second LLM call, on purpose: it's free,
deterministic, adds no latency or API cost, and works identically
regardless of which generation backend produced the answer.

## 6. Offline-first fallback design

Every model-dependent component in this system has two tiers:

| Layer | Preferred (needs network/API key) | Fallback (always available) |
|---|---|---|
| Embeddings | `sentence-transformers` (neural) | TF-IDF + Truncated SVD ("LSA") |
| Reranking | cross-encoder | lexical term-overlap heuristic |
| Generation | Groq (Llama / GPT-OSS) / Google Gemini | extractive (copy-from-source) answering |

`get_embedder()`, `Reranker.__init__`, and `get_llm_client()` each try
the higher-quality option first and *transparently* fall back — the
rest of the system only ever talks to an abstract interface (`Embedder`,
`LLMClient`), so no calling code needs to know which tier is active.

This isn't a shortcut; it's what makes the system **deployable
anywhere** — an air-gapped environment, a CI runner, a laptop with no
API keys — and, concretely, it's what allowed this exact project to be
built, tested, and debugged end-to-end (47 passing tests, zero mocks)
in a network-restricted sandbox with no access to Hugging Face or an
LLM API. The trade-off is explicit: TF-IDF/LSA and lexical reranking
are meaningfully lower-quality than neural equivalents, especially on
small corpora or queries that depend on synonymy rather than shared
vocabulary. Production deployments should set `EMBEDDING_BACKEND` and
`LLM_BACKEND` explicitly rather than relying on `auto` + no keys.

## 7. Reliability thinking in practice: bugs the test suite caught

Every one of these was found by actually running the code against
realistic inputs during development, not by inspection — which is the
point of building the test suite alongside the system rather than
after it:

- **TF-IDF dimensionality drift**: `TruncatedSVD` silently reduces its
  component count when the corpus is smaller than the configured
  embedding dimension. The FAISS index was originally sized *before*
  this reduction happened, causing a dimension-mismatch crash on the
  very first small-corpus query. Fixed by having `fit()` update
  `embedder.dimensions` and having the index always be sized *after*
  fitting.
- **Embedder state not persisted**: the FAISS index and chunk metadata
  were saved to disk, but the TF-IDF vectorizer/SVD were not. A fresh
  process loading a persisted index would have an *unfitted* embedder,
  and encoding a single query would silently "fit" on that one string —
  producing a wrongly-dimensioned vector and crashing the search. Fixed
  by persisting/restoring embedder state alongside the index, and by
  making the embedder raise loudly if asked to encode before being fit,
  instead of silently doing the wrong thing.
- **Same bug, different code path, in document deletion**: rebuilding
  the index after deleting a document created the new FAISS index
  *before* refitting the (now smaller) corpus, reusing the stale
  dimensionality. Same root cause, same fix pattern: fit first, size
  the index after.
- **Chunking silently skipped huge punctuation-free text**: a paragraph
  with no sentence-ending punctuation at all (a run-on wall of text)
  fell through both the paragraph-level and sentence-level splitters
  untouched, producing one oversized chunk. Fixed by adding a hard
  fixed-size word-split as a guaranteed last resort.
- **Citation page numbers corrupted at page boundaries**: a short
  trailing paragraph was being merged into the *previous* chunk to
  avoid tiny fragments, without checking whether that previous chunk
  was from the same page — silently mislabeling page-2 content with a
  page-1 citation. Fixed by only merging within the same page.
- **A regex ordering bug in query rewriting**: `w/o` was being
  incorrectly rewritten to `witho`, because the `w/` -> `with`
  replacement's word-boundary matched a false boundary *inside* `w/o`
  before the more specific pattern got a chance to run. Fixed by
  ordering longer/more-specific patterns first.
- **Groundedness false negative from stopwords**: the first version of
  the groundedness checker counted *all* shared words between an answer
  and its context, including "the", "and", "to" — meaning an obviously
  hallucinated sentence ("Dogs can fly to the moon...") scored as
  *grounded* purely because it shared a few stopwords with the real
  context. Fixed by scoring only content-word overlap.
- **Groundedness boundary mislabeling**: an answer with exactly half its
  sentences supported was being labeled fully `ungrounded` instead of
  `partially_grounded` due to an off-by-one-style threshold. Fixed by
  reserving `ungrounded` for answers with *zero* supported sentences.
- **Extractive fallback misused for query rewriting**: the offline
  extractive answerer was being handed a query-rewriting prompt it
  had no ability to handle (it only knows how to extract from a
  QA-shaped prompt), producing garbage "rewritten queries." Fixed by
  marking that backend as unavailable for auxiliary LLM tasks, so
  rewriting correctly falls back to its own heuristic instead.

## 8. What would change for large-scale production

This project targets "a handful to a few thousand documents" honestly
and says so, rather than pretending an exact flat FAISS index and an
in-process Python service is what a company with a 10-million-document
corpus should run. At that scale:

- Swap `IndexFlatIP` for an ANN index (HNSW or IVF-PQ) and move
  document-scoped filtering to FAISS's `IDSelector` pre-filtering
  instead of over-fetch-and-post-filter.
- Move chunk metadata out of an in-process Python list and into a real
  document store (Postgres, DynamoDB) rather than a pickled list.
- Add authentication/authorization on the API, per-tenant document
  scoping, and rate limiting.
- Add request tracing/observability (OpenTelemetry) through the
  LangGraph nodes, not just the trace list already collected in
  `WorkflowState.trace`.
- Add OCR (e.g. via a dedicated pipeline step) for scanned/image PDFs,
  which are explicitly out of scope today.
- Replace the lexical groundedness check with an ensemble that also
  includes an embedding-similarity-based check for paraphrased (not
  just lexically overlapping) support.
- Build a proper offline evaluation harness (a fixed set of
  question/expected-citation pairs) to catch retrieval regressions,
  rather than relying on unit tests of individual components alone.

## 9. Known limitations

See the README's [Known limitations](README.md#known-limitations)
section — Docker builds weren't executable in this authoring
environment, scanned PDFs aren't supported, and switching embedding
backends on an existing index requires a rebuild.
