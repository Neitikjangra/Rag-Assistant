# --- Backend API image -----------------------------------------------------
# Multi-stage build: a build stage compiles/installs Python dependencies
# into an isolated location, and the final runtime stage copies only that
# result plus the application source, keeping the shipped image free of
# build toolchains and pip's download cache.
FROM python:3.11-slim AS builder

WORKDIR /build
COPY requirements.txt .

# Only the backend needs to be installed into this image; streamlit and
# its own heavy deps are unnecessary here (they live in Dockerfile.streamlit)
# but are left in the shared requirements.txt for simplicity of a single
# source of truth -- pip's resolver handles the overlap fine, and the
# image is still meaningfully smaller than including a duplicate frontend.
RUN pip install --no-cache-dir --user -r requirements.txt

FROM python:3.11-slim AS runtime

# faiss-cpu and numpy occasionally need libgomp at runtime for OpenMP.
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 1000 appuser
WORKDIR /app

COPY --from=builder /root/.local /home/appuser/.local
COPY app/ ./app/
COPY data/sample_docs ./data/sample_docs

ENV PATH=/home/appuser/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN mkdir -p /app/app/store /app/data/uploads && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request,sys; urllib.request.urlopen('http://localhost:8000/api/v1/health').read(); sys.exit(0)" || exit 1

CMD ["uvicorn", "app.api.main:app", "--host", "0.0.0.0", "--port", "8000"]
