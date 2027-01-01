import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Settings {
  appName: string;
  apiV1Prefix: string;
  dataDir: string;
  indexDir: string;
  uploadDir: string;
  chunkSizeTokens: number;
  chunkOverlapTokens: number;
  minChunkTokens: number;
  embeddingBackend: 'auto' | 'sentence-transformers' | 'tfidf';
  tfidfDimensions: number;
  retrievalTopK: number;
  rerankTopK: number;
  useCrossEncoderReranker: boolean;
  enableQueryRewrite: boolean;
  maxRetrievalRetries: number;
  groundednessRetryThreshold: number;
  llmBackend: 'auto' | 'groq' | 'gemini' | 'extractive';
  groqApiKey: string | null;
  groqModel: string;
  geminiApiKey: string | null;
  geminiModel: string;
  llmTemperature: number;
  llmMaxTokens: number;
  groundednessMinOverlap: number;
  allowedOrigins: string[];
}

function parseIntEnv(key: string, fallback: number): number {
  const val = process.env[key];
  if (!val) return fallback;
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseFloatEnv(key: string, fallback: number): number {
  const val = process.env[key];
  if (!val) return fallback;
  const parsed = Number.parseFloat(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBoolEnv(key: string, fallback: boolean): boolean {
  const val = process.env[key];
  if (!val) return fallback;
  return !['false', '0', 'no', 'off'].includes(val.trim().toLowerCase());
}

export function getSettings(): Settings {
  const baseDir = process.cwd();
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const writableRoot = isServerless ? path.join(os.tmpdir(), 'rag-assistant') : baseDir;
  const dataDir = isServerless ? path.join(writableRoot, 'data') : path.join(baseDir, 'data');
  const indexDir = path.join(writableRoot, 'app', 'store');
  const uploadDir = path.join(dataDir, 'uploads');

  for (const dir of [dataDir, indexDir]) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // Ignore read-only filesystem errors outside writable paths
    }
  }

  const rawEmbeddingBackend = (process.env.EMBEDDING_BACKEND || 'auto').trim().toLowerCase();
  const embeddingBackend: Settings['embeddingBackend'] =
    rawEmbeddingBackend === 'tfidf' || rawEmbeddingBackend === 'sentence-transformers'
      ? rawEmbeddingBackend
      : 'auto';

  const rawLlmBackend = (process.env.LLM_BACKEND || 'auto').trim().toLowerCase();
  const llmBackend: Settings['llmBackend'] =
    rawLlmBackend === 'groq' || rawLlmBackend === 'gemini' || rawLlmBackend === 'extractive'
      ? rawLlmBackend
      : 'auto';

  const geminiModelEnv = (process.env.GEMINI_MODEL || '').trim();
  const geminiModel =
    !geminiModelEnv || geminiModelEnv === 'gemini-3.6-flash' ? 'gemini-helium' : geminiModelEnv;

  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');

  return {
    appName: 'RAG Assistant',
    apiV1Prefix: '/api/v1',
    dataDir,
    indexDir,
    uploadDir,
    chunkSizeTokens: parseIntEnv('CHUNK_SIZE_TOKENS', 350),
    chunkOverlapTokens: parseIntEnv('CHUNK_OVERLAP_TOKENS', 60),
    minChunkTokens: parseIntEnv('MIN_CHUNK_TOKENS', 40),
    embeddingBackend,
    tfidfDimensions: parseIntEnv('TFIDF_DIMENSIONS', 256),
    retrievalTopK: parseIntEnv('RETRIEVAL_TOP_K', 8),
    rerankTopK: parseIntEnv('RERANK_TOP_K', 4),
    useCrossEncoderReranker: parseBoolEnv('USE_CROSS_ENCODER_RERANKER', false),
    enableQueryRewrite: parseBoolEnv('ENABLE_QUERY_REWRITE', true),
    maxRetrievalRetries: parseIntEnv('MAX_RETRIEVAL_RETRIES', 1),
    groundednessRetryThreshold: parseFloatEnv('GROUNDEDNESS_RETRY_THRESHOLD', 0.35),
    llmBackend,
    groqApiKey: process.env.GROQ_API_KEY?.trim() || null,
    groqModel: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
    geminiModel,
    llmTemperature: parseFloatEnv('LLM_TEMPERATURE', 0.1),
    llmMaxTokens: parseIntEnv('LLM_MAX_TOKENS', 1000),
    groundednessMinOverlap: parseFloatEnv('GROUNDEDNESS_MIN_OVERLAP', 0.2),
    allowedOrigins,
  };
}
