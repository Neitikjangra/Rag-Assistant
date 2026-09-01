"""
Pluggable LLM backends for grounded answer generation.

Same philosophy as the embedding layer: define one small interface
(`LLMClient`), implement it against Groq and Google Gemini, and provide
a fully offline extractive fallback so the API and UI are exercisable
end-to-end with zero API keys configured (important for local dev, CI,
and this project's own test suite). `get_llm_client()` auto-selects the
best available backend based on which API keys are present.

All prompts instruct the model to answer *only* from the provided
context and to say so explicitly when the context is insufficient --
this is the primary lever (alongside the groundedness checker in
`groundedness.py` and reranking upstream) for reducing hallucination.
"""
from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from collections.abc import Iterator

from app.config import Settings

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "You are a careful, precise assistant that answers questions using ONLY the "
    "excerpts provided in the context below. Follow these rules strictly:\n"
    "1. Base every claim in your answer on the provided context. Do not use outside "
    "knowledge.\n"
    "2. If the context does not contain enough information to answer, say so plainly "
    "instead of guessing.\n"
    "3. Where useful, refer to sources by their bracketed number, e.g. [1], [2].\n"
    "4. Be concise and directly answer the question first before adding detail."
)


def build_user_prompt(question: str, context_blocks: list[str]) -> str:
    context = "\n\n".join(context_blocks) if context_blocks else "(no relevant context found)"
    return f"Context:\n{context}\n\nQuestion: {question}\n\nAnswer:"


class LLMClient(ABC):
    name: str
    is_available: bool = True

    @abstractmethod
    def generate(self, system_prompt: str, user_prompt: str, max_tokens: int | None = None) -> str:
        ...

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        """Default: fake streaming by yielding the full response in one chunk.
        Real backends override this with true token streaming."""
        yield self.generate(system_prompt, user_prompt)


class GroqLLM(LLMClient):
    """Groq's inference API is OpenAI-compatible (same request/response
    shape), so this mirrors the standard chat-completions pattern. Groq's
    distinguishing feature is inference speed (LPU hardware, often
    sub-100ms time-to-first-token), which makes it a good fit for the
    streaming endpoint in particular."""

    def __init__(self, settings: Settings):
        from groq import Groq

        self.name = f"groq:{settings.groq_model}"
        self._model = settings.groq_model
        self._temperature = settings.llm_temperature
        self._max_tokens = settings.llm_max_tokens
        self._client = Groq(api_key=settings.groq_api_key)

    def generate(self, system_prompt: str, user_prompt: str, max_tokens: int | None = None) -> str:
        response = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            max_completion_tokens=max_tokens or self._max_tokens,
            temperature=self._temperature,
        )
        return response.choices[0].message.content or ""

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        stream = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            max_completion_tokens=self._max_tokens,
            temperature=self._temperature,
            stream=True,
        )
        for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta


class GeminiLLM(LLMClient):
    """Google's unified `google-genai` SDK. Unlike the OpenAI-style APIs,
    system instructions and generation parameters are passed via a single
    `GenerateContentConfig` rather than a "system" message in the
    conversation list, and text is read from `response.text` rather than
    a `choices[0].message` structure."""

    def __init__(self, settings: Settings):
        from google import genai

        self.name = f"gemini:{settings.gemini_model}"
        self._model = settings.gemini_model
        self._temperature = settings.llm_temperature
        self._max_tokens = settings.llm_max_tokens
        self._client = genai.Client(api_key=settings.gemini_api_key)

    def generate(self, system_prompt: str, user_prompt: str, max_tokens: int | None = None) -> str:
        from google.genai import types

        response = self._client.models.generate_content(
            model=self._model,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=self._temperature,
                max_output_tokens=max_tokens or self._max_tokens,
            ),
        )
        return response.text or ""

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        from google.genai import types

        stream = self._client.models.generate_content_stream(
            model=self._model,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=self._temperature,
                max_output_tokens=self._max_tokens,
            ),
        )
        for chunk in stream:
            if chunk.text:
                yield chunk.text


class ExtractiveLLM(LLMClient):
    """Zero-dependency, zero-API-key fallback.

    Instead of generating free-form text, it composes an answer directly
    from the highest-scoring sentences in the retrieved context. This is
    strictly less fluent than a real LLM, but it is, by construction,
    100% grounded -- every word comes verbatim from the source documents
    -- which makes it a useful default for demos, tests, and offline
    environments where no model API is configured.
    """

    name = "extractive-fallback"
    # Deliberately False: this backend only knows how to compose an answer
    # from a `build_user_prompt()`-shaped QA prompt. It has no general
    # instruction-following ability, so auxiliary steps like query
    # rewriting (`retrieval/query_rewrite.py`) must treat it as
    # "unavailable" and use their own non-LLM heuristics instead, rather
    # than feeding it a prompt it can't handle and getting nonsense back.
    is_available = False

    def __init__(self, settings: Settings | None = None):
        self._max_sentences = 5

    def generate(self, system_prompt: str, user_prompt: str, max_tokens: int | None = None) -> str:
        # `user_prompt` follows build_user_prompt()'s "Context:\n...\n\nQuestion: ...\n\nAnswer:"
        # shape; pull the context section back out heuristically.
        import re

        match = re.search(r"Context:\n(.*)\n\nQuestion:", user_prompt, re.S)
        context = match.group(1) if match else ""
        if not context.strip() or "(no relevant context found)" in context:
            return (
                "I don't have enough information in the ingested documents to answer "
                "this question."
            )
        sentences = re.split(r"(?<=[.!?])\s+", context)
        sentences = [s.strip() for s in sentences if len(s.strip()) > 20]
        selected = sentences[: self._max_sentences]
        if not selected:
            return "I don't have enough information in the ingested documents to answer this question."
        return (
            "Based on the retrieved excerpts: "
            + " ".join(selected)
            + "\n\n(Note: this response was assembled directly from source text by the "
            "offline extractive fallback -- no generative LLM backend is configured.)"
        )


def get_llm_client(settings: Settings) -> LLMClient:
    backend = settings.llm_backend
    if backend in ("auto", "groq") and settings.groq_api_key:
        try:
            client = GroqLLM(settings)
            logger.info("Using LLM backend: %s", client.name)
            return client
        except Exception as exc:  # noqa: BLE001
            if backend == "groq":
                raise
            logger.warning("Groq backend unavailable (%s).", exc)

    if backend in ("auto", "gemini") and settings.gemini_api_key:
        try:
            client = GeminiLLM(settings)
            logger.info("Using LLM backend: %s", client.name)
            return client
        except Exception as exc:  # noqa: BLE001
            if backend == "gemini":
                raise
            logger.warning("Gemini backend unavailable (%s).", exc)

    client = ExtractiveLLM(settings)
    logger.info("Using LLM backend: %s (no API key configured)", client.name)
    return client
