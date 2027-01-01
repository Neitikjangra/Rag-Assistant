import 'dotenv/config';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer, { MulterError } from 'multer';
import { getSettings } from './config.ts';
import {
  runCoreEvaluation,
  runFullEvaluation,
  runSingleBackendEvaluation,
} from './evaluation/benchmark.ts';
import { checkGroundedness } from './generation/groundedness.ts';
import {
  buildUserPrompt,
  getFallbackLlmChain,
  SUPPORTED_BACKENDS,
  type SupportedBackendId,
  SYSTEM_PROMPT,
} from './generation/llm.ts';
import { UnsupportedFileTypeError } from './ingestion/loaders.ts';
import { heuristicRewrite } from './retrieval/queryRewrite.ts';
import { getDisplayScore, type QueryRequest } from './schemas.ts';
import { IngestionError, NotFoundError, RagService } from './service.ts';
import { makeSnippet } from './utils.ts';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt', '.md', '.markdown']);
const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_UPLOAD_FILES = 10;
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_DOC_IDS = 50;

function formatSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const windowStart = now - windowMs;

    // Keep map bounded if many distinct IPs hit the server
    if (hits.size > 1000) {
      for (const [ip, timestamps] of hits) {
        const recent = timestamps.filter((t) => t > windowStart);
        if (recent.length === 0) hits.delete(ip);
        else hits.set(ip, recent);
      }
    }

    const existing = (hits.get(key) || []).filter((t) => t > windowStart);
    if (existing.length >= maxRequests) {
      res.status(429).json({
        detail: 'Too many requests. Please wait a moment and try again.',
        error_type: 'rate_limit_exceeded',
      });
      return;
    }

    existing.push(now);
    hits.set(key, existing);
    next();
  };
}

function validateDocIds(raw: unknown): string[] | null | { error: string } {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw)) {
    return { error: 'doc_ids must be an array of document IDs.' };
  }
  if (raw.length > MAX_DOC_IDS) {
    return { error: `doc_ids cannot contain more than ${MAX_DOC_IDS} items.` };
  }
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !DOC_ID_RE.test(item)) {
      return { error: 'One or more document IDs are invalid.' };
    }
    cleaned.push(item);
  }
  return cleaned;
}

function validateTopK(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(1, Math.min(20, Math.round(raw)));
}

function sanitizeClientErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : '';
  if (!raw) return 'An unexpected error occurred. Please try again.';
  // Avoid returning verbose upstream JSON payloads or filesystem paths
  if (raw.length > 260 || raw.includes('/app/') || raw.includes('node_modules')) {
    return 'Unable to complete the request right now. Please try again.';
  }
  return raw;
}

export function createApiApp() {
  const settings = getSettings();
  const service = new RagService(settings);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (omit X-Frame-Options so embedded previews work smoothly)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  });

  // Strict CORS: allow same-origin requests and explicitly configured origins only
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (settings.allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_FILE_SIZE_BYTES,
      files: MAX_UPLOAD_FILES,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        cb(new UnsupportedFileTypeError(`Unsupported file type '${ext || 'unknown'}'. Supported: .pdf, .txt, .md`));
        return;
      }
      cb(null, true);
    },
  });

  const ingestLimiter = createRateLimiter(20, 60_000);
  const queryLimiter = createRateLimiter(40, 60_000);
  const evalLimiter = createRateLimiter(12, 60_000);

  const api = express.Router();

  api.get('/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(service.health());
  });

  api.post(
    '/ingest',
    ingestLimiter,
    upload.array('files', MAX_UPLOAD_FILES),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const files = req.files as Express.Multer.File[] | undefined;
        if (!files || files.length === 0) {
          res.status(422).json({
            detail: 'At least one .pdf, .txt, or .md file is required.',
            error_type: 'validation_error',
          });
          return;
        }
        const payload = files.map((f) => ({
          filename: f.originalname,
          buffer: f.buffer,
        }));
        const result = await service.ingestFiles(payload);
        res.setHeader('Cache-Control', 'no-store');
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  api.get('/documents', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(service.listDocuments());
  });

  api.delete('/documents', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(service.clearAllDocuments());
  });

  api.delete('/documents/:docId', (req: Request, res: Response, next: NextFunction) => {
    try {
      const docId = String(req.params.docId || '');
      if (!DOC_ID_RE.test(docId)) {
        res.status(400).json({
          detail: 'Invalid document ID.',
          error_type: 'validation_error',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(service.deleteDocument(docId));
    } catch (err) {
      next(err);
    }
  });

  api.get('/backends', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ backends: service.getSupportedBackends() });
  });

  api.post('/evaluate/core', evalLimiter, async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const report = await runCoreEvaluation(settings);
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  api.post('/evaluate/backend', evalLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawBackend = String(req.body?.backend_id || '').trim();
      if (!(SUPPORTED_BACKENDS as readonly string[]).includes(rawBackend)) {
        res.status(422).json({
          detail: `Unsupported backend_id. Expected one of: ${SUPPORTED_BACKENDS.join(', ')}`,
          error_type: 'validation_error',
        });
        return;
      }
      const probeCount =
        typeof req.body?.probe_count === 'number' && Number.isFinite(req.body.probe_count)
          ? Math.max(1, Math.min(5, Math.round(req.body.probe_count)))
          : undefined;
      const result = await runSingleBackendEvaluation(
        settings,
        rawBackend as SupportedBackendId,
        { probeCount },
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  api.post('/evaluate', evalLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const includeRemote =
        typeof req.body?.include_remote_backends === 'boolean'
          ? req.body.include_remote_backends
          : true;
      const report = await runFullEvaluation(settings, {
        includeRemoteBackends: includeRemote,
      });
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  api.post('/query', queryLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = (req.body ?? {}) as QueryRequest;
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (question.length < 3 || question.length > 2000) {
        res.status(422).json({
          detail: 'Question must be between 3 and 2000 characters.',
          error_type: 'validation_error',
        });
        return;
      }
      const docIds = validateDocIds(body.doc_ids);
      if (docIds && !Array.isArray(docIds)) {
        res.status(422).json({ detail: docIds.error, error_type: 'validation_error' });
        return;
      }
      const topK = validateTopK(body.top_k, service.settings.retrievalTopK);
      const backendOverride: SupportedBackendId | null =
        body.llm_backend && (SUPPORTED_BACKENDS as readonly string[]).includes(body.llm_backend)
          ? (body.llm_backend as SupportedBackendId)
          : null;
      const result = await service.query(question, docIds, topK, backendOverride);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  api.post('/query/stream', queryLimiter, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as QueryRequest;
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    if (question.length < 3 || question.length > 2000) {
      res.status(422).json({
        detail: 'Question must be between 3 and 2000 characters.',
        error_type: 'validation_error',
      });
      return;
    }
    const docIds = validateDocIds(body.doc_ids);
    if (docIds && !Array.isArray(docIds)) {
      res.status(422).json({ detail: docIds.error, error_type: 'validation_error' });
      return;
    }
    const topK = validateTopK(body.top_k, service.settings.retrievalTopK);

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const startedAt = process.hrtime.bigint();

    try {
      const backendOverride: SupportedBackendId | null =
        body.llm_backend && (SUPPORTED_BACKENDS as readonly string[]).includes(body.llm_backend)
          ? (body.llm_backend as SupportedBackendId)
          : null;
      const activeLlm = service.resolveLlm(backendOverride);

      // Fast local rewrite + retrieval + rerank measured in microseconds
      const retrieveStart = process.hrtime.bigint();
      const rewritten = heuristicRewrite(question);
      const retrieved = service.vectorStore.search(rewritten, topK, docIds);
      const reranked = service.reranker.rerank(
        rewritten,
        retrieved,
        service.settings.rerankTopK,
      );
      const retrievalLatencyUs = Math.max(
        1,
        Math.round(Number(process.hrtime.bigint() - retrieveStart) / 1000),
      );

      const citations = reranked.map((rc) => ({
        chunk_id: rc.chunk.chunk_id,
        filename: rc.chunk.filename,
        page_number: rc.chunk.page_number,
        snippet: makeSnippet(rc.chunk.text),
        score: Math.round(getDisplayScore(rc) * 10000) / 10000,
      }));

      // Emit meta + citations immediately (sub-millisecond) so Evidence panel fills right away
      if (!clientClosed) {
        res.write(
          formatSse('meta', {
            rewritten_question: rewritten,
            num_context_chunks: reranked.length,
            embedding_backend: service.embedder.name,
            llm_backend: activeLlm.name,
            citations,
            retrieval_latency_us: retrievalLatencyUs,
          }),
        );
      }

      const contextBlocks = reranked.map((rc, i) => {
        const pageSuffix = rc.chunk.page_number ? `, page ${rc.chunk.page_number}` : '';
        return `[${i + 1}] (source: ${rc.chunk.filename}${pageSuffix})\n${rc.chunk.text}`;
      });
      const prompt = buildUserPrompt(question, contextBlocks);

      const fallbackChain = getFallbackLlmChain(service.settings, activeLlm);
      const fullParts: string[] = [];

      for (const candidate of fallbackChain) {
        if (clientClosed) break;
        const candidateParts: string[] = [];
        try {
          for await (const token of candidate.stream(SYSTEM_PROMPT, prompt)) {
            if (clientClosed) break;
            if (!token) continue;
            candidateParts.push(token);
            res.write(formatSse('token', { text: token }));
          }
          if (candidateParts.length > 0) {
            fullParts.push(...candidateParts);
            break;
          }
        } catch (err) {
          // If tokens were already emitted mid-stream, stop gracefully rather than duplicating text
          if (candidateParts.length > 0) {
            fullParts.push(...candidateParts);
            break;
          }
          console.warn(
            `Stream backend ${candidate.name} unavailable, falling back:`,
            err instanceof Error ? err.message.slice(0, 140) : 'unknown error',
          );
        }
      }

      if (clientClosed) {
        res.end();
        return;
      }

      const answerText = fullParts.join('');
      const groundedness = checkGroundedness(
        answerText,
        reranked.map((rc) => rc.chunk.text),
        service.settings,
      );
      const totalLatencyMs = Math.round((Number(process.hrtime.bigint() - startedAt) / 1e6) * 10) / 10;

      res.write(
        formatSse('done', {
          answer: answerText,
          citations,
          groundedness: {
            label: groundedness.label,
            score: groundedness.score,
            unsupported_sentences: groundedness.unsupported_sentences,
          },
          latency_ms: totalLatencyMs,
          retrieval_latency_us: retrievalLatencyUs,
        }),
      );
      res.end();
    } catch (err) {
      if (!clientClosed) {
        res.write(formatSse('error', { detail: sanitizeClientErrorMessage(err) }));
      }
      res.end();
    }
  });

  app.use(settings.apiV1Prefix, api);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 422;
      const detail =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File exceeds the 15 MB upload limit.'
          : err.code === 'LIMIT_FILE_COUNT'
            ? `You can upload up to ${MAX_UPLOAD_FILES} files at once.`
            : 'Invalid file upload request.';
      res.status(status).json({ detail, error_type: 'upload_error' });
      return;
    }
    if (err instanceof UnsupportedFileTypeError) {
      res.status(422).json({ detail: err.message, error_type: 'unsupported_file_type' });
      return;
    }
    if (err instanceof IngestionError) {
      res.status(422).json({ detail: err.message, error_type: 'ingestion_error' });
      return;
    }
    if (err instanceof NotFoundError) {
      res.status(404).json({ detail: err.message, error_type: 'not_found' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ detail: 'Invalid JSON request body.', error_type: 'bad_request' });
      return;
    }
    console.error('Unhandled API error:', err);
    res.status(500).json({
      detail: 'Something went wrong while processing your request.',
      error_type: 'internal_error',
    });
  });

  return { app, service, settings };
}
