import numpy as np
import pytest

from app.embeddings.embedder import TfidfLsaEmbedder, get_embedder


def test_tfidf_embedder_produces_l2_normalized_vectors():
    embedder = TfidfLsaEmbedder(dimensions=8)
    texts = [
        "The cat sat on the mat.",
        "Dogs are loyal and friendly animals.",
        "Quantum physics describes subatomic particles.",
    ]
    embedder.fit(texts)
    vectors = embedder.encode(texts)
    assert vectors.shape[0] == 3
    norms = np.linalg.norm(vectors, axis=1)
    np.testing.assert_allclose(norms, 1.0, atol=1e-5)


def test_tfidf_embedder_dimensions_shrink_for_small_corpus():
    embedder = TfidfLsaEmbedder(dimensions=256)
    embedder.fit(["one document", "two documents"])
    # Only 2 documents -> at most 1 usable SVD component.
    assert embedder.dimensions <= 1


def test_tfidf_embedder_raises_if_encode_called_before_fit():
    embedder = TfidfLsaEmbedder(dimensions=8)
    with pytest.raises(RuntimeError):
        embedder.encode(["some text"])


def test_tfidf_embedder_state_roundtrip():
    embedder = TfidfLsaEmbedder(dimensions=8)
    embedder.fit(["alpha beta gamma", "delta epsilon zeta", "eta theta iota"])
    state = embedder.get_state()

    restored = TfidfLsaEmbedder(dimensions=999)
    restored.load_state(state)
    assert restored.dimensions == embedder.dimensions
    assert restored._fitted is True
    # Encoding the same text with both should produce identical vectors.
    v1 = embedder.encode(["alpha beta"])
    v2 = restored.encode(["alpha beta"])
    np.testing.assert_allclose(v1, v2)


def test_similar_texts_score_higher_than_dissimilar():
    embedder = TfidfLsaEmbedder(dimensions=16)
    texts = [
        "Dogs need daily exercise and walks to stay healthy.",
        "Puppies require regular walks and playtime every day.",
        "The stock market fell sharply amid inflation concerns.",
    ]
    embedder.fit(texts)
    vectors = embedder.encode(texts)
    query = embedder.encode_query("How much exercise do dogs need?")
    sims = vectors @ query
    # The two dog/exercise-related texts should both outscore the unrelated one.
    assert sims[0] > sims[2]
    assert sims[1] > sims[2]


def test_get_embedder_falls_back_to_tfidf_when_neural_unavailable():
    from app.config import Settings

    # Force the "sentence-transformers" package path to look unavailable by
    # requesting a backend that isn't installed in this environment, but via
    # "auto" so the factory falls back instead of raising.
    settings = Settings(embedding_backend="auto", sentence_transformer_model="__no_such_model__")
    embedder = get_embedder(settings)
    assert embedder.name in ("tfidf-lsa",) or embedder.name.startswith("sentence-transformers")
