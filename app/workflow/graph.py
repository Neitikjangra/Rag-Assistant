"""
The agentic, multi-step RAG workflow, expressed as a LangGraph state
machine.

Why a graph instead of one linear function? Two reasons:
  1. It makes each stage (rewrite -> retrieve -> rerank -> generate ->
     verify) an independently testable, independently swappable node
     with an explicit, typed state contract (`WorkflowState`) flowing
     between them -- exactly the "modular workflow construction" this
     project is meant to demonstrate.
  2. It lets the pipeline be genuinely *agentic* rather than a fixed
     pipeline: the `should_retry` conditional edge inspects the
     groundedness check and can route back to `rewrite_query` for
     another retrieval attempt (with a broader/rephrased query) before
     giving up -- bounded by `max_retrieval_retries` so it always
     terminates.

Graph shape:

    rewrite_query -> retrieve -> rerank -> generate -> check_groundedness
                                                              |
                                          (low score & retries left) --> rewrite_query (loop)
                                                              |
                                                (else) --> finalize -> END
"""
from __future__ import annotations

import logging
import time

from app.utils import make_snippet
from langgraph.graph import END, StateGraph

from app.config import Settings
from app.generation.groundedness import check_groundedness
from app.generation.llm import LLMClient, SYSTEM_PROMPT, build_user_prompt
from app.retrieval.query_rewrite import rewrite_query
from app.retrieval.reranker import Reranker
from app.retrieval.vector_store import VectorStore
from app.schemas import Citation, GroundednessLabel, QueryResponse, WorkflowState

logger = logging.getLogger(__name__)


class RagWorkflow:
    """Owns a compiled LangGraph pipeline bound to a specific vector store,
    reranker, and LLM client (each already resolved to a concrete backend
    by the factories in `embeddings/`, `retrieval/`, and `generation/`)."""

    def __init__(
        self,
        settings: Settings,
        vector_store: VectorStore,
        reranker: Reranker,
        llm: LLMClient,
    ):
        self.settings = settings
        self.vector_store = vector_store
        self.reranker = reranker
        self.llm = llm
        self._graph = self._build_graph()

    # -- node implementations -------------------------------------------------
    def _node_rewrite_query(self, state: WorkflowState) -> WorkflowState:
        if not self.settings.enable_query_rewrite:
            state.rewritten_question = state.original_question
            return state
        prior_failed = state.retrieval_attempts > 0
        rewritten = rewrite_query(state.original_question, self.llm, prior_attempt_failed=prior_failed)
        state.rewritten_question = rewritten
        state.log("rewrite_query", rewritten=rewritten, attempt=state.retrieval_attempts + 1)
        return state

    def _node_retrieve(self, state: WorkflowState) -> WorkflowState:
        query = state.rewritten_question or state.original_question
        results = self.vector_store.search(query, top_k=state.top_k, doc_ids=state.doc_ids)
        state.retrieved = results
        state.retrieval_attempts += 1
        state.log("retrieve", num_results=len(results), query=query)
        return state

    def _node_rerank(self, state: WorkflowState) -> WorkflowState:
        reranked = self.reranker.rerank(
            state.rewritten_question or state.original_question,
            state.retrieved,
            top_n=self.settings.rerank_top_k,
        )
        state.reranked = reranked
        state.log("rerank", backend=self.reranker.backend, kept=len(reranked))
        return state

    def _node_generate(self, state: WorkflowState) -> WorkflowState:
        context_blocks = [
            f"[{i+1}] (source: {rc.chunk.filename}"
            + (f", page {rc.chunk.page_number}" if rc.chunk.page_number else "")
            + f")\n{rc.chunk.text}"
            for i, rc in enumerate(state.reranked)
        ]
        prompt = build_user_prompt(state.original_question, context_blocks)
        answer = self.llm.generate(SYSTEM_PROMPT, prompt)
        state.answer = answer
        state.log("generate", llm_backend=self.llm.name, answer_len=len(answer))
        return state

    def _node_check_groundedness(self, state: WorkflowState) -> WorkflowState:
        context_texts = [rc.chunk.text for rc in state.reranked]
        result = check_groundedness(state.answer or "", context_texts, self.settings)
        state.groundedness = result
        state.log("check_groundedness", label=result.label.value, score=result.score)
        return state

    def _node_finalize(self, state: WorkflowState) -> WorkflowState:
        state.log("finalize")
        return state

    # -- conditional routing -----------------------------------------------
    def _should_retry(self, state: WorkflowState) -> str:
        assert state.groundedness is not None
        can_retry = state.retrieval_attempts <= self.settings.max_retrieval_retries
        poorly_grounded = (
            state.groundedness.label == GroundednessLabel.ungrounded
            or state.groundedness.score < self.settings.groundedness_retry_threshold
        )
        if poorly_grounded and can_retry and self.vector_store.num_chunks > 0:
            logger.info(
                "Groundedness score %.2f below retry threshold; re-attempting retrieval (attempt %d).",
                state.groundedness.score,
                state.retrieval_attempts + 1,
            )
            return "retry"
        return "finalize"

    # -- graph assembly ----------------------------------------------------
    def _build_graph(self):
        graph = StateGraph(WorkflowState)
        graph.add_node("rewrite_query", self._node_rewrite_query)
        graph.add_node("retrieve", self._node_retrieve)
        graph.add_node("rerank", self._node_rerank)
        graph.add_node("generate", self._node_generate)
        graph.add_node("check_groundedness", self._node_check_groundedness)
        graph.add_node("finalize", self._node_finalize)

        graph.set_entry_point("rewrite_query")
        graph.add_edge("rewrite_query", "retrieve")
        graph.add_edge("retrieve", "rerank")
        graph.add_edge("rerank", "generate")
        graph.add_edge("generate", "check_groundedness")
        graph.add_conditional_edges(
            "check_groundedness",
            self._should_retry,
            {"retry": "rewrite_query", "finalize": "finalize"},
        )
        graph.add_edge("finalize", END)
        return graph.compile()

    # -- public entrypoint ---------------------------------------------------
    def run(self, question: str, doc_ids: list[str] | None, top_k: int | None) -> QueryResponse:
        start = time.perf_counter()
        initial_state = WorkflowState(
            original_question=question,
            doc_ids=doc_ids,
            top_k=top_k or self.settings.retrieval_top_k,
        )
        final_state_dict = self._graph.invoke(initial_state)
        state = (
            final_state_dict
            if isinstance(final_state_dict, WorkflowState)
            else WorkflowState.model_validate(final_state_dict)
        )

        citations = [
            Citation(
                chunk_id=rc.chunk.chunk_id,
                filename=rc.chunk.filename,
                page_number=rc.chunk.page_number,
                snippet=make_snippet(rc.chunk.text),
                score=round(rc.display_score, 4),
            )
            for rc in state.reranked
        ]
        latency_ms = (time.perf_counter() - start) * 1000
        return QueryResponse(
            answer=state.answer or "",
            original_question=state.original_question,
            rewritten_question=state.rewritten_question,
            citations=citations,
            groundedness=state.groundedness,
            retrieval_attempts=state.retrieval_attempts,
            embedding_backend=self.vector_store.embedder.name,
            llm_backend=self.llm.name,
            latency_ms=round(latency_ms, 1),
        )
