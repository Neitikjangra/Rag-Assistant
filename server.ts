import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { getSettings } from './server/config.ts';
import { checkGroundedness } from './server/generation/groundedness.ts';
import { buildUserPrompt, SYSTEM_PROMPT } from './server/generation/llm.ts';
import { UnsupportedFileTypeError } from './server/ingestion/loaders.ts';
import { rewriteQuery } from './server/retrieval/queryRewrite.ts';
import { getDisplayScore, type QueryRequest } from './server/schemas.ts';
import { IngestionError, NotFoundError, RagService } from './server/service.ts';
import { makeSnippet } from './server/utils.ts';

const PORT = 3000;
const HOST = '0.0.0.0';

function formatSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

async function createServer() {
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
      const result = await service.query(question, body.doc_ids ?? null, body.top_k ?? null);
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
      const rewritten = await rewriteQuery(question, service.llm);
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
          llm_backend: service.llm.name,
        }),
      );

      const contextBlocks = reranked.map((rc, i) => {
        const pageSuffix = rc.chunk.page_number ? `, page ${rc.chunk.page_number}` : '';
        return `[${i + 1}] (source: ${rc.chunk.filename}${pageSuffix})\n${rc.chunk.text}`;
      });
      const prompt = buildUserPrompt(question, contextBlocks);

      const fullParts: string[] = [];
      for await (const token of service.llm.stream(SYSTEM_PROMPT, prompt)) {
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

  // Error handling matching app/api/main.py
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

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.join(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    const status = service.health();
    console.log(
      `Ready on http://${HOST}:${PORT} | embedding_backend=${status.embedding_backend} llm_backend=${status.llm_backend} documents=${status.documents_indexed} chunks=${status.chunks_indexed}`,
    );
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
