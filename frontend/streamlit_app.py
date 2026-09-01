"""
Streamlit frontend for the RAG Assistant API.

Deliberately a thin client: every piece of "intelligence" (ingestion,
retrieval, generation, groundedness) lives in the FastAPI service. This
app only handles presentation -- file upload, chat history, streaming
token display, and rendering citations / groundedness as an
observability layer on top of the API's response. That separation is
what lets the API be reused by anything else (a CLI, another frontend,
a different team's app) without duplicating logic here.

Run with:  streamlit run frontend/streamlit_app.py
Configure the backend URL via the RAG_API_URL environment variable
(defaults to http://localhost:8000/api/v1, matching docker-compose).
"""
from __future__ import annotations

import json
import os

import requests
import streamlit as st

API_URL = os.environ.get("RAG_API_URL", "http://localhost:8000/api/v1")

st.set_page_config(page_title="RAG Assistant", page_icon=":material/menu_book:", layout="wide")


def inject_styles() -> None:
    st.markdown(
        """
        <style>
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&display=swap');

        :root {
            --ink: #17232b;
            --muted: #64747a;
            --paper: #f7f5ef;
            --panel: #fffdf8;
            --line: #dfe5df;
            --teal: #126b68;
            --teal-soft: #e4f1ed;
            --coral: #d8664f;
            --shadow: 0 18px 50px rgba(29, 53, 51, .08);
        }

        html, body, [class*="css"] { font-family: 'Manrope', sans-serif; }
        .stApp {
            color: var(--ink);
            background: var(--paper);
            background-image: radial-gradient(rgba(18, 107, 104, .07) 1px, transparent 1px);
            background-size: 22px 22px;
        }
        [data-testid="stHeader"] { background: rgba(247, 245, 239, .84); }
        [data-testid="stSidebar"] {
            background: #173b3b;
            border-right: 0;
        }
        [data-testid="stSidebar"] * { color: #edf5ef; }
        [data-testid="stSidebar"] .stCaption,
        [data-testid="stSidebar"] [data-testid="stMarkdownContainer"] p { color: #b8cfca; }
        [data-testid="stSidebar"] hr { border-color: rgba(237, 245, 239, .16); }
        [data-testid="stSidebar"] [data-testid="stMetric"] {
            background: rgba(255, 255, 255, .08);
            border: 1px solid rgba(255, 255, 255, .12);
            border-radius: 10px;
            padding: .75rem;
        }
        [data-testid="stSidebar"] [data-testid="stMetricValue"] { color: #fff; }
        [data-testid="stSidebar"] .stButton button {
            border-color: rgba(255, 255, 255, .25);
            background: rgba(255, 255, 255, .08);
            color: #fff;
        }
        [data-testid="stSidebar"] .stButton button:hover { border-color: #9ed8ca; color: #fff; }
        [data-testid="stSidebar"] [data-testid="stFileUploaderDropzone"] {
            background: rgba(255, 255, 255, .06);
            border: 1px dashed rgba(255, 255, 255, .3);
        }
        h1, h2, h3 { letter-spacing: -.03em; color: var(--ink); }
        .brand-mark {
            display: flex; align-items: center; gap: .65rem; margin: .4rem 0 1.6rem;
            font-weight: 800; font-size: 1.05rem; letter-spacing: -.02em;
        }
        .brand-mark span {
            display: grid; place-items: center; width: 2.1rem; height: 2.1rem;
            border-radius: 9px; background: #e6a45d; color: #173b3b; font-size: 1.1rem;
        }
        .eyebrow {
            color: var(--teal); font-family: 'DM Mono', monospace; font-size: .72rem;
            font-weight: 500; letter-spacing: .08em; text-transform: uppercase; margin-bottom: .8rem;
        }
        .hero {
            max-width: 760px; padding: 2.2rem 0 1.6rem;
        }
        .hero h1 { font-size: clamp(2.3rem, 5vw, 4.4rem); line-height: 1.02; margin: 0; }
        .hero p { color: var(--muted); font-size: 1.02rem; margin: 1rem 0 0; max-width: 590px; }
        .signal-row { display: flex; gap: .55rem; flex-wrap: wrap; margin-top: 1.4rem; }
        .signal {
            display: inline-flex; align-items: center; gap: .4rem; padding: .42rem .7rem;
            border: 1px solid var(--line); border-radius: 999px; background: rgba(255,253,248,.78);
            color: var(--muted); font-family: 'DM Mono', monospace; font-size: .7rem;
        }
        .signal b { color: var(--teal); font-weight: 500; }
        [data-testid="stChatMessage"] {
            border: 1px solid var(--line); border-radius: 14px; padding: 1rem 1.1rem;
            background: rgba(255, 253, 248, .78); box-shadow: 0 8px 25px rgba(29, 53, 51, .035); color: #17232b !important;
        }
        [data-testid="stChatMessage"] p,
        [data-testid="stChatMessage"] span,
        [data-testid="stChatMessage"] small,
        [data-testid="stChatMessage"] label {
            color: #17232b !important;
            -webkit-text-fill-color: #17232b !important;
        }

        /* Rewritten query */
        [data-testid="stChatMessage"] .stCaption,
        [data-testid="stChatMessage"] [class*="caption"] {
            color: #17232b !important;
            -webkit-text-fill-color: #17232b !important;
        }

        /* =========================================
        MODEL / SOURCE BADGES
        ========================================= */

        [data-testid="stChatMessage"] code {
            color: #9ed8ca !important;
            -webkit-text-fill-color: #9ed8ca !important;
            background: #6f7073 !important;
        }

        [data-testid="stChatMessage"] code * {
            color: #9ed8ca !important;
            -webkit-text-fill-color: #9ed8ca !important;
        }
        [data-testid="stChatMessage"] [data-testid="stMarkdownContainer"] { line-height: 1.7; color: #17232b !important; }
        [data-testid="stChatInput"] { background: var(--panel); border-radius: 14px; box-shadow: var(--shadow); }
        [data-testid="stChatInput"] textarea { font-family: 'Manrope', sans-serif; color: #ffffff !important; caret-color: #ffffff !important;  }
        [data-testid="stExpander"] {
            border: 1px solid var(--line);
            border-radius: 10px;
            background: var(--panel);
        }

        /* Expander header - always readable */
        [data-testid="stExpander"] details > summary {
            background: #f3f1ec !important;
            color: #17232b !important;
        }

        /* Everything inside the expander header */
        [data-testid="stExpander"] details > summary * {
            color: #17232b !important;
        }

        /* Expander content */
        [data-testid="stExpander"] details > div {
            color: #17232b !important;
        }

        [data-testid="stExpander"] details > div * {
            color: #17232b !important;
        }
        
        .source-card {
            border-left: 3px solid var(--coral);
            background: #fffaf1;
            padding: .75rem 1rem;
            margin: .75rem 0;
            border-radius: 0 8px 8px 0;

            /* Typography */
            color: var(--ink) !important;
            text-align: left !important;
            font-family: 'Manrope', sans-serif !important;
            font-size: .92rem;
            line-height: 1.65 !important;
            letter-spacing: normal !important;
            word-spacing: normal !important;

            /* Text wrapping */
            white-space: normal !important;
            overflow-wrap: anywhere !important;
            word-break: normal !important;
        }

        .source-card strong {
            display: block;
            color: var(--ink) !important;
            font-family: 'Manrope', sans-serif !important;
            font-weight: 700;
            letter-spacing: normal !important;
            line-height: 1.4;
            margin-bottom: .35rem;
        }

        .source-card small {
            display: block;
            color: var(--muted) !important;
            font-family: 'DM Mono', monospace !important;
            font-size: .75rem;
            letter-spacing: normal !important;
            line-height: 1.5;
            margin-bottom: .5rem;
        }

        .source-card p {
            color: var(--ink) !important;
            font-family: 'Manrope', sans-serif !important;
            text-align: left !important;
            letter-spacing: normal !important;
            word-spacing: normal !important;
            line-height: 1.65 !important;
            margin: .4rem 0 0;
        }
        .grounded-card {
            display: inline-flex; align-items: center; gap: .55rem; border-radius: 999px;
            padding: .45rem .8rem; background: var(--teal-soft); color: var(--teal);
            font-family: 'DM Mono', monospace; font-size: .72rem; text-transform: uppercase;
        }
        @media (max-width: 720px) {
            .hero { padding-top: 1rem; }
            .hero h1 { font-size: 2.5rem; }
        }
        </style>
        """,
        unsafe_allow_html=True,
    )


inject_styles()


# ---------------------------------------------------------------------------
# API client helpers
# ---------------------------------------------------------------------------
def api_get(path: str):
    r = requests.get(f"{API_URL}{path}", timeout=30)
    r.raise_for_status()
    return r.json()


def api_post(path: str, **kwargs):
    r = requests.post(f"{API_URL}{path}", timeout=120, **kwargs)
    if r.status_code >= 400:
        raise RuntimeError(r.json().get("detail", r.text))
    return r.json()


def api_delete(path: str):
    r = requests.delete(f"{API_URL}{path}", timeout=30)
    r.raise_for_status()
    return r.json()


def stream_query(question: str, doc_ids: list[str] | None):
    """Yields (event_type, data_dict) tuples parsed from the backend's SSE stream."""
    payload = {"question": question, "doc_ids": doc_ids}
    with requests.post(f"{API_URL}/query/stream", json=payload, stream=True, timeout=120) as r:
        r.raise_for_status()
        event_type = None
        for raw_line in r.iter_lines(decode_unicode=True):
            if raw_line is None or raw_line == "":
                continue
            if raw_line.startswith("event:"):
                event_type = raw_line.split(":", 1)[1].strip()
            elif raw_line.startswith("data:"):
                data = json.loads(raw_line.split(":", 1)[1].strip())
                yield event_type, data


# ---------------------------------------------------------------------------
# Sidebar: health, ingestion, document management
# ---------------------------------------------------------------------------
with st.sidebar:
    st.markdown('<div class="brand-mark"><span>✦</span> RAG Assistant</div>', unsafe_allow_html=True)

    try:
        health = api_get("/health")
        st.markdown('<div class="signal"><b>●</b> SYSTEM ONLINE</div>', unsafe_allow_html=True)
        st.caption(f"Embedding backend: `{health['embedding_backend']}`")
        st.caption(f"LLM backend: `{health['llm_backend']}`")
        stat_cols = st.columns(2)
        stat_cols[0].metric("Documents", health["documents_indexed"])
        stat_cols[1].metric("Chunks", health["chunks_indexed"])
    except Exception as exc:  # noqa: BLE001
        st.error(f"Cannot reach backend at {API_URL}\n\n{exc}")
        st.stop()

    st.divider()
    st.subheader("Ingest documents")
    uploaded = st.file_uploader(
        "Upload PDF, TXT, or Markdown files", type=["pdf", "txt", "md"], accept_multiple_files=True
    )
    if uploaded and st.button("Ingest uploaded files", type="primary", use_container_width=True):
        files_payload = [("files", (f.name, f.getvalue())) for f in uploaded]
        with st.spinner(f"Ingesting {len(uploaded)} file(s)..."):
            try:
                result = api_post("/ingest", files=files_payload)
                st.success(
                    f"Indexed {result['total_chunks_indexed']} chunks from "
                    f"{len(result['documents'])} new document(s)."
                )
            except Exception as exc:  # noqa: BLE001
                st.error(str(exc))
        st.rerun()

    st.divider()
    st.subheader("Indexed documents")
    try:
        doc_list = api_get("/documents")["documents"]
    except Exception:  # noqa: BLE001
        doc_list = []

    if not doc_list:
        st.caption("No documents indexed yet.")
    else:
        for doc in doc_list:
            cols = st.columns([4, 1])
            cols[0].markdown(f"**{doc['filename']}**  \n{doc['num_chunks']} chunks")
            if cols[1].button("🗑️", key=f"del-{doc['doc_id']}", help="Delete this document"):
                api_delete(f"/documents/{doc['doc_id']}")
                st.rerun()

    st.divider()
    st.subheader("Retrieval scope")
    doc_options = {d["filename"]: d["doc_id"] for d in doc_list}
    selected_filenames = st.multiselect(
        "Restrict answers to specific documents (optional)",
        options=list(doc_options.keys()),
        help="Leave empty to search across the full corpus (document-scoped retrieval).",
    )
    selected_doc_ids = [doc_options[f] for f in selected_filenames] or None

    use_streaming = st.toggle("Stream responses", value=True)


# ---------------------------------------------------------------------------
# Main chat area
# ---------------------------------------------------------------------------
st.markdown(
    '<section class="hero"><div class="eyebrow">Private knowledge workspace</div>'
    '<h1>Find the signal<br>in your documents.</h1>'
    '<p>Ask naturally. Get answers anchored to the files you trust, with the evidence visible when it matters.</p>'
    '<div class="signal-row"><span class="signal"><b>01</b> INGEST</span>'
    '<span class="signal"><b>02</b> RETRIEVE</span><span class="signal"><b>03</b> VERIFY</span></div></section>',
    unsafe_allow_html=True,
)

if "messages" not in st.session_state:
    st.session_state.messages = []

for msg in st.session_state.messages:
    with st.chat_message(msg["role"]):
        st.markdown(msg["content"])


def render_groundedness_badge(groundedness: dict) -> None:
    label = groundedness["label"]
    score = groundedness["score"]
    color = {"grounded": "green", "partially_grounded": "orange", "ungrounded": "red"}.get(
        label, "gray"
    )
    status = label.replace("_", " ")
    st.markdown(
        f'<div class="grounded-card"><span style="color:{color}">●</span> {status} · {score:.0%}</div>',
        unsafe_allow_html=True,
    )
    if groundedness.get("unsupported_sentences"):
        with st.expander("⚠️ Sentences not clearly supported by the source documents"):
            for s in groundedness["unsupported_sentences"]:
                st.markdown(f"- {s}")


def render_citations(citations: list[dict]) -> None:
    if not citations:
        return
    with st.expander(f"📎 {len(citations)} source citation(s)"):
        for i, c in enumerate(citations, start=1):
            page = f", page {c['page_number']}" if c.get("page_number") else ""
            st.markdown(
                f'<div class="source-card"><strong>[{i}] {c["filename"]}{page}</strong>'
                f'<br><small>relevance {c["score"]:.3f}</small><br>{c["snippet"]}</div>',
                unsafe_allow_html=True,
            )


if not doc_list:
    st.info("Upload at least one document in the sidebar to get started.")

question = st.chat_input("Ask a question about your ingested documents...")

if question:
    st.session_state.messages.append({"role": "user", "content": question})
    with st.chat_message("user"):
        st.markdown(question)

    with st.chat_message("assistant"):
        if use_streaming:
            placeholder = st.empty()
            answer_parts: list[str] = []
            meta_box = st.empty()
            final_payload = None
            try:
                for event_type, data in stream_query(question, selected_doc_ids):
                    if event_type == "meta":
                        meta_box.caption(
                            f"Rewritten query: *{data['rewritten_question']}* · "
                            f"{data['num_context_chunks']} context chunk(s) · "
                            f"`{data['embedding_backend']}` + `{data['llm_backend']}`"
                        )
                    elif event_type == "token":
                        answer_parts.append(data["text"])
                        placeholder.markdown("".join(answer_parts) + "▌")
                    elif event_type == "done":
                        final_payload = data
                        placeholder.markdown(data["answer"])
            except Exception as exc:  # noqa: BLE001
                st.error(f"Error: {exc}")
                final_payload = None

            if final_payload:
                render_groundedness_badge(final_payload["groundedness"])
                render_citations(final_payload["citations"])
                st.session_state.messages.append(
                    {"role": "assistant", "content": final_payload["answer"]}
                )
        else:
            with st.spinner("Thinking..."):
                try:
                    result = api_post(
                        "/query",
                        json={"question": question, "doc_ids": selected_doc_ids},
                    )
                    st.markdown(result["answer"])
                    if result.get("rewritten_question"):
                        st.caption(f"Rewritten query: *{result['rewritten_question']}*")
                    render_groundedness_badge(result["groundedness"])
                    render_citations(result["citations"])
                    st.caption(
                        f"{result['retrieval_attempts']} retrieval attempt(s) · "
                        f"{result['latency_ms']:.0f} ms · "
                        f"`{result['embedding_backend']}` + `{result['llm_backend']}`"
                    )
                    st.session_state.messages.append(
                        {"role": "assistant", "content": result["answer"]}
                    )
                except Exception as exc:  # noqa: BLE001
                    st.error(f"Error: {exc}")
