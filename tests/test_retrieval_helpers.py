from app.config import Settings
from app.retrieval.query_rewrite import heuristic_rewrite, rewrite_query
from app.retrieval.reranker import Reranker
from app.schemas import Chunk, RetrievedChunk


def _rc(text: str, score: float) -> RetrievedChunk:
    chunk = Chunk(doc_id="d1", filename="f.txt", text=text, chunk_index=0, token_count=len(text.split()))
    return RetrievedChunk(chunk=chunk, similarity_score=score)


def test_heuristic_reranker_prefers_lexically_relevant_chunk():
    settings = Settings(use_cross_encoder_reranker=False)
    reranker = Reranker(settings)
    assert reranker.backend == "heuristic-lexical"

    candidates = [
        _rc("Exercise helps dogs stay healthy and happy.", score=0.5),
        _rc("The weather today is sunny with a light breeze.", score=0.6),
    ]
    ranked = reranker.rerank("How much exercise do dogs need?", candidates, top_n=2)
    assert ranked[0].chunk.text.startswith("Exercise helps dogs")


def test_reranker_respects_top_n():
    settings = Settings(use_cross_encoder_reranker=False)
    reranker = Reranker(settings)
    candidates = [_rc(f"chunk number {i} about dogs", 0.1 * i) for i in range(5)]
    ranked = reranker.rerank("dogs", candidates, top_n=2)
    assert len(ranked) == 2


def test_reranker_empty_candidates_returns_empty():
    settings = Settings(use_cross_encoder_reranker=False)
    reranker = Reranker(settings)
    assert reranker.rerank("anything", [], top_n=3) == []


def test_heuristic_rewrite_expands_abbreviations_and_strips_filler():
    result = heuristic_rewrite("Could you please tell me about pricing w/o the discount?")
    assert "please" not in result.lower()
    assert "without" in result.lower()


def test_rewrite_query_falls_back_to_heuristic_when_llm_unavailable():
    result = rewrite_query("Could you please explain the refund policy?", llm=None)
    assert "please" not in result.lower()
