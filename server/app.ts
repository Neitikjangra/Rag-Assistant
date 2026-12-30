import 'dotenv/config';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { getSettings } from './config.ts';
import {
  runCoreEvaluation,
  runFullEvaluation,
  runSingleBackendEvaluation,
} from './evaluation/benchmark.ts';
import { checkGroundedness } from './generation/groundedness.ts';
import {
  buildUserPrompt,
  SUPPORTED_BACKENDS,
  type SupportedBackendId,
  SYSTEM_PROMPT,
} from './generation/llm.ts';
import { UnsupportedFileTypeError } from './ingestion/loaders.ts';
import { rewriteQuery } from './retrieval/queryRewrite.ts';
import { getDisplayScore, type QueryRequest } from './schemas.ts';
import { IngestionError, NotFoundError, RagService } from './service.ts';
import { makeSnippet } from './utils.ts';

function formatSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function createApiApp() {
  const settings = getSettings();
  const service = new RagService(settings);

  const app = express();
  app.use(cors({ origin: settings.allowedOrigins, credentials: true }));
  app.use(express.json({ limit: '5mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  const api = express.Router();

  api.get('/health', (_req: Request, res: Response) => {
    res.json(service.health());
  });

  api.post(
    '/ingest',
    upload.array('files'),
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
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  api.get('/documents', (_req: Request, res: Response) => {
    res.json(service.listDocuments());
  });

  api.delete('/documents/:docId', (req: Request, res: Response, next: NextFunction) => {
    try {
      const docId = String(req.params.docId || '');
      res.json(service.deleteDocument(docId));
    } catch (err) {
      next(err);
    }
  });

  api.get('/backends', (_req: Request, res: Response) => {
    res.json({ backends: service.getSupportedBackends() });
  });

  api.post('/evaluate/core', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const report = await runCoreEvaluation(settings);
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  api.post('/evaluate/backend', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawBackend = String(req.body?.backend_id || '').trim();
      if (!(SUPPORTED_BACKENDS as readonly string[]).includes(rawBackend)) {
        res.status(422).json({
          detail: `Unsupported backend_id '${rawBackend}'. Expected one of: ${SUPPORTED_BACKENDS.join(', ')}`,
          error_type: 'validation_error',
        });
        return;
      }
      const probeCount =
        typeof req.body?.probe_count === 'number' ? req.body.probe_count : undefined;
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

  api.post('/evaluate', async (req: Request, res: Response, next: NextFunction) => {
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

  api.post('/query', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as QueryRequest;
      const question = typeof body?.question === 'string' ? body.question.trim() : '';
      if (question.length < 3 || question.length > 2000) {
        res.status(422).json({
          detail: 'question must be between 3 and 2000 characters.',
          error_type: 'validation_error',
        });
        return;
      }
      const backendOverride: SupportedBackendId | null =
        body.llm_backend && (SUPPORTED_BACKENDS as readonly string[]).includes(body.llm_backend)
          ? (body.llm_backend as SupportedBackendId)
          : null;
      const result = await service.query(
        question,
        body.doc_ids ?? null,
        body.top_k ?? null,
        backendOverride,
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  api.post('/query/stream', async (req: Request, res: Response) => {
    const body = req.body as QueryRequest;
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    if (question.length < 3 || question.length > 2000) {
      res.status(422).json({
        detail: 'question must be between 3 and 2000 characters.',
        error_type: 'validation_error',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const backendOverride: SupportedBackendId | null =
        body.llm_backend && (SUPPORTED_BACKENDS as readonly string[]).includes(body.llm_backend)
          ? (body.llm_backend as SupportedBackendId)
          : null;
      const activeLlm = service.resolveLlm(backendOverride);

      const rewritten = await rewriteQuery(question, activeLlm);
      const topK = body.top_k ?? service.settings.retrievalTopK;
      const retrieved = service.vectorStore.search(rewritten, topK, body.doc_ids ?? null);
      const reranked = service.reranker.rerank(
        rewritten,
        retrieved,
        service.settings.rerankTopK,
      );

      res.write(
        formatSse('meta', {
          rewritten_question: rewritten,
          num_context_chunks: reranked.length,
          embedding_backend: service.embedder.name,
          llm_backend: activeLlm.name,
        }),
      );

      const contextBlocks = reranked.map((rc, i) => {
        const pageSuffix = rc.chunk.page_number ? `, page ${rc.chunk.page_number}` : '';
        return `[${i + 1}] (source: ${rc.chunk.filename}${pageSuffix})\n${rc.chunk.text}`;
      });
      const prompt = buildUserPrompt(question, contextBlocks);

      const fullParts: string[] = [];
      for await (const token of activeLlm.stream(SYSTEM_PROMPT, prompt)) {
        fullParts.push(token);
        res.write(formatSse('token', { text: token }));
      }

      const answerText = fullParts.join('');
      const groundedness = checkGroundedness(
        answerText,
        reranked.map((rc) => rc.chunk.text),
        service.settings,
      );
      const citations = reranked.map((rc) => ({
        chunk_id: rc.chunk.chunk_id,
        filename: rc.chunk.filename,
        page_number: rc.chunk.page_number,
        snippet: makeSnippet(rc.chunk.text),
        score: Math.round(getDisplayScore(rc) * 10000) / 10000,
      }));

      res.write(
        formatSse('done', {
          answer: answerText,
          citations,
          groundedness: {
            label: groundedness.label,
            score: groundedness.score,
            unsupported_sentences: groundedness.unsupported_sentences,
          },
        }),
      );
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.write(formatSse('error', { detail: message }));
      res.end();
    }
  });

  app.use(settings.apiV1Prefix, api);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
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
    if (err instanceof Error) {
      res.status(400).json({ detail: err.message, error_type: 'bad_request' });
      return;
    }
    res.status(500).json({ detail: 'Internal server error', error_type: 'internal_error' });
  });

  return { app, service, settings };
}
