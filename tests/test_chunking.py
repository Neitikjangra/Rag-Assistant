from app.config import Settings
from app.ingestion.chunking import chunk_pages
from app.ingestion.loaders import PageText


def _settings(**overrides) -> Settings:
    base = dict(chunk_size_tokens=40, chunk_overlap_tokens=8, min_chunk_tokens=5)
    base.update(overrides)
    return Settings(**base)


def test_short_text_produces_single_chunk():
    settings = _settings()
    pages = [PageText(text="A short paragraph that fits in one chunk easily.", page_number=1)]
    chunks = chunk_pages(pages, doc_id="d1", filename="f.txt", settings=settings)
    assert len(chunks) == 1
    assert chunks[0].chunk_index == 0
    assert chunks[0].page_number == 1


def test_long_text_is_split_into_multiple_chunks_with_overlap():
    settings = _settings()
    paragraphs = [
        " ".join(f"sentence{i}-{j}." for j in range(15)) for i in range(6)
    ]
    text = "\n\n".join(paragraphs)
    pages = [PageText(text=text, page_number=1)]
    chunks = chunk_pages(pages, doc_id="d1", filename="f.txt", settings=settings)

    assert len(chunks) > 1
    # every chunk should respect the token budget within a reasonable margin
    for c in chunks:
        assert c.token_count <= settings.chunk_size_tokens * 1.5
    # consecutive chunks should share some overlapping words (context preserved)
    words0 = set(chunks[0].text.split())
    words1 = set(chunks[1].text.split())
    assert words0 & words1, "expected overlapping tokens between consecutive chunks"


def test_text_with_no_sentence_punctuation_is_hard_split():
    """Regression test: a wall of text with no '.', '!', or '?' to split on
    must still be broken into budget-respecting chunks (previously fell
    through paragraph AND sentence splitting untouched)."""
    settings = _settings(chunk_size_tokens=30, chunk_overlap_tokens=5, min_chunk_tokens=3)
    text = " ".join(f"word{i}" for i in range(200))
    pages = [PageText(text=text, page_number=1)]
    chunks = chunk_pages(pages, doc_id="d1", filename="f.txt", settings=settings)

    assert len(chunks) > 1
    # Each chunk should respect the token budget plus the overlap margin
    # seeded from the previous chunk (overlap is added on top of the
    # budget by design, so a chunk of pure hard-split pieces can be up to
    # `chunk_size_tokens + chunk_overlap_tokens`, not less).
    for c in chunks:
        assert c.token_count <= settings.chunk_size_tokens + settings.chunk_overlap_tokens


def test_tiny_trailing_fragment_is_merged_into_previous_chunk():
    settings = _settings(chunk_size_tokens=20, chunk_overlap_tokens=2, min_chunk_tokens=8)
    # First paragraph fills a full chunk, second paragraph is a tiny fragment
    # that alone would fall below min_chunk_tokens.
    text = (" ".join(f"w{i}" for i in range(20))) + "\n\ntiny bit"
    pages = [PageText(text=text, page_number=1)]
    chunks = chunk_pages(pages, doc_id="d1", filename="f.txt", settings=settings)
    # The tiny fragment should not become its own standalone under-sized chunk.
    assert all(c.token_count >= settings.min_chunk_tokens for c in chunks) or len(chunks) == 1


def test_page_numbers_are_preserved_across_pages():
    settings = _settings()
    pages = [
        PageText(text="Content from page one.", page_number=1),
        PageText(text="Content from page two.", page_number=2),
    ]
    chunks = chunk_pages(pages, doc_id="d1", filename="f.pdf", settings=settings)
    page_numbers = {c.page_number for c in chunks}
    assert page_numbers == {1, 2}


def test_chunk_text_never_empty():
    settings = _settings()
    pages = [PageText(text="Some real content here.", page_number=1)]
    chunks = chunk_pages(pages, doc_id="d1", filename="f.txt", settings=settings)
    for c in chunks:
        assert c.text.strip()
