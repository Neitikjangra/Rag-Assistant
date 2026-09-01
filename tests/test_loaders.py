import pytest

from app.ingestion.loaders import (
    PDF_EXTRACTION_VERSION,
    UnsupportedFileTypeError,
    infer_doc_type,
    load_markdown,
    load_pdf,
    load_txt,
)
from app.schemas import DocumentType
from tests.conftest import FIXTURES_DIR


def test_infer_doc_type_supported():
    assert PDF_EXTRACTION_VERSION == "layout-v1"
    assert infer_doc_type("report.pdf") == DocumentType.pdf
    assert infer_doc_type("notes.txt") == DocumentType.txt
    assert infer_doc_type("readme.md") == DocumentType.md
    assert infer_doc_type("READ.MARKDOWN") == DocumentType.md


def test_infer_doc_type_unsupported_raises():
    with pytest.raises(UnsupportedFileTypeError):
        infer_doc_type("archive.zip")


def test_load_txt_extracts_content():
    pages = load_txt(FIXTURES_DIR / "benefits.txt")
    assert len(pages) == 1
    assert "401(k)" in pages[0].text
    assert pages[0].page_number is None


def test_load_markdown_strips_syntax_but_keeps_text():
    pages = load_markdown(FIXTURES_DIR / "policies.md")
    assert len(pages) == 1
    text = pages[0].text
    assert "#" not in text  # heading markers stripped
    assert "Travel Expenses" in text  # heading content preserved
    assert "Meal Reimbursement" in text


def test_load_pdf_extracts_text_per_page():
    pages = load_pdf(FIXTURES_DIR / "onboarding.pdf")
    assert len(pages) >= 1
    joined = " ".join(p.text for p in pages)
    assert "UltraBook" in joined
    assert all(p.page_number is not None for p in pages)
