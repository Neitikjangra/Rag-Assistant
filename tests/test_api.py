from tests.conftest import FIXTURES_DIR, fixture_bytes


def _ingest_all(client):
    files = [
        ("files", ("benefits.txt", fixture_bytes("benefits.txt"), "text/plain")),
        ("files", ("policies.md", fixture_bytes("policies.md"), "text/markdown")),
        ("files", ("onboarding.pdf", fixture_bytes("onboarding.pdf"), "application/pdf")),
    ]
    return client.post("/api/v1/ingest", files=files)


def test_health_before_any_ingestion(app_client):
    r = app_client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["documents_indexed"] == 0
    assert body["embedding_backend"] == "tfidf-lsa"
    assert body["llm_backend"] == "extractive-fallback"


def test_ingest_multiple_formats(app_client):
    r = _ingest_all(app_client)
    assert r.status_code == 200
    body = r.json()
    assert len(body["documents"]) == 3
    assert body["total_chunks_indexed"] > 0
    filenames = {d["filename"] for d in body["documents"]}
    assert filenames == {"benefits.txt", "policies.md", "onboarding.pdf"}


def test_ingest_is_idempotent_for_identical_file(app_client):
    _ingest_all(app_client)
    r = _ingest_all(app_client)  # same files again
    assert r.status_code == 200
    assert r.json()["total_chunks_indexed"] == 0  # nothing new indexed
    assert len(r.json()["documents"]) == 0


def test_ingest_rejects_unsupported_file_type(app_client):
    r = app_client.post(
        "/api/v1/ingest",
        files=[("files", ("malware.exe", b"binary-content", "application/octet-stream"))],
    )
    assert r.status_code == 422
    assert r.json()["error_type"] == "unsupported_file_type"


def test_query_returns_grounded_answer_with_citations(app_client):
    _ingest_all(app_client)
    r = app_client.post("/api/v1/query", json={"question": "How many vacation days do employees get?"})
    assert r.status_code == 200
    body = r.json()
    assert "20" in body["answer"] or "vacation" in body["answer"].lower()
    assert len(body["citations"]) > 0
    assert body["groundedness"]["label"] in ("grounded", "partially_grounded")
    assert body["embedding_backend"] == "tfidf-lsa"
    assert body["retrieval_attempts"] >= 1


def test_query_validates_short_question(app_client):
    r = app_client.post("/api/v1/query", json={"question": "hi"})
    assert r.status_code == 422


def test_query_with_unknown_doc_id_returns_400(app_client):
    _ingest_all(app_client)
    r = app_client.post(
        "/api/v1/query", json={"question": "a valid length question", "doc_ids": ["does-not-exist"]}
    )
    assert r.status_code == 400


def test_document_scoped_query_restricts_context(app_client):
    _ingest_all(app_client)
    docs = app_client.get("/api/v1/documents").json()["documents"]
    space_doc = next(d for d in docs if d["filename"] == "onboarding.pdf")

    r = app_client.post(
        "/api/v1/query",
        json={"question": "What is the meal reimbursement limit?", "doc_ids": [space_doc["doc_id"]]},
    )
    assert r.status_code == 200
    citations = r.json()["citations"]
    assert all(c["filename"] == "onboarding.pdf" for c in citations)


def test_list_and_delete_documents(app_client):
    _ingest_all(app_client)
    docs = app_client.get("/api/v1/documents").json()["documents"]
    assert len(docs) == 3

    doc_id = docs[0]["doc_id"]
    r = app_client.delete(f"/api/v1/documents/{doc_id}")
    assert r.status_code == 200
    assert r.json()["deleted"] is True
    assert r.json()["remaining_documents"] == 2

    remaining = app_client.get("/api/v1/documents").json()["documents"]
    assert len(remaining) == 2
    assert doc_id not in {d["doc_id"] for d in remaining}


def test_delete_unknown_document_returns_404(app_client):
    r = app_client.delete("/api/v1/documents/does-not-exist")
    assert r.status_code == 404


def test_query_stream_emits_meta_token_and_done_events(app_client):
    _ingest_all(app_client)
    with app_client.stream(
        "POST", "/api/v1/query/stream", json={"question": "What is the 401k match?"}
    ) as r:
        assert r.status_code == 200
        events = "".join(r.iter_text())
    assert "event: meta" in events
    assert "event: token" in events
    assert "event: done" in events


def test_query_after_document_deletion_still_works(app_client):
    """Regression coverage: deleting a document shrinks the corpus (and can
    shrink TF-IDF/LSA dimensionality); subsequent queries must not crash."""
    _ingest_all(app_client)
    docs = app_client.get("/api/v1/documents").json()["documents"]
    app_client.delete(f"/api/v1/documents/{docs[0]['doc_id']}")

    r = app_client.post("/api/v1/query", json={"question": "Tell me about company policies here"})
    assert r.status_code == 200
