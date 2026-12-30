import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Settings } from '../config.ts';
import {
  createLlmClientByBackend,
  SUPPORTED_BACKENDS,
  type SupportedBackendId,
} from '../generation/llm.ts';
import { heuristicRewrite } from '../retrieval/queryRewrite.ts';
import { RagService } from '../service.ts';
import { RagWorkflow } from '../workflow/graph.ts';
import { runCoreTestSuite, type TestSuiteSummary } from './testSuite.ts';

export interface EvalCase {
  id: string;
  question: string;
  expected_filename: string;
  category: 'exact' | 'numeric' | 'paraphrase';
}

export const SAMPLE_EVAL_DATASET: EvalCase[] = [
  {
    id: 'benefits-health',
    question: 'When does health insurance coverage begin for full-time employees?',
    expected_filename: 'benefits.txt',
    category: 'exact',
  },
  {
    id: 'benefits-401k',
    question: 'What is the 401(k) company match and vesting period?',
    expected_filename: 'benefits.txt',
    category: 'numeric',
  },
  {
    id: 'benefits-wellness',
    question: 'Can I get money back for a gym membership or fitness gear?',
    expected_filename: 'benefits.txt',
    category: 'paraphrase',
  },
  {
    id: 'policies-flights',
    question: 'When is business class permitted for flights?',
    expected_filename: 'policies.md',
    category: 'exact',
  },
  {
    id: 'policies-meals',
    question: 'What is the daily meal reimbursement limit and receipt rule?',
    expected_filename: 'policies.md',
    category: 'numeric',
  },
  {
    id: 'policies-deadline',
    question: 'How long do I have to file travel expenses after a trip ends?',
    expected_filename: 'policies.md',
    category: 'paraphrase',
  },
  {
    id: 'onboarding-laptop',
    question: 'What laptop model and specs do new hires receive?',
    expected_filename: 'onboarding.pdf',
    category: 'exact',
  },
  {
    id: 'onboarding-vacation',
    question: 'How many paid vacation days and public holidays do employees get?',
    expected_filename: 'onboarding.pdf',
    category: 'numeric',
  },
  {
    id: 'onboarding-remote',
    question: 'What are the rules for working from home and morning meetings?',
    expected_filename: 'onboarding.pdf',
    category: 'paraphrase',
  },
];

export interface RetrievalQueryResult {
  id: string;
  question: string;
  category: EvalCase['category'];
  expected_filename: string;
  raw_rank: number | null;
  reranked_rank: number | null;
  top_raw_files: string[];
  top_reranked_files: string[];
  retrieval_latency_ms: number;
  hit_raw_at_1: boolean;
  hit_raw_at_2: boolean;
  hit_raw_at_3: boolean;
  hit_reranked_at_1: boolean;
  hit_reranked_at_2: boolean;
  hit_reranked_at_3: boolean;
}

export interface RetrievalMetrics {
  num_queries: number;
  num_documents: number;
  num_chunks: number;
  raw_recall_at_1: number;
  raw_recall_at_2: number;
  raw_recall_at_3: number;
  raw_mrr: number;
  reranked_recall_at_1: number;
  reranked_recall_at_2: number;
  reranked_recall_at_3: number;
  reranked_mrr: number;
  avg_retrieval_latency_ms: number;
  p95_retrieval_latency_ms: number;
  per_query: RetrievalQueryResult[];
}

export interface BackendSampleResult {
  question: string;
  latency_ms: number;
  groundedness_label?: string;
  groundedness_score?: number;
  retrieval_attempts?: number;
  answer_preview?: string;
  top_citation?: string | null;
  error?: string;
}

export interface BackendBenchmarkResult {
  backend_id: SupportedBackendId;
  model_name: string;
  configured: boolean;
  status: 'passed' | 'error' | 'not_configured';
  avg_latency_ms: number | null;
  min_latency_ms: number | null;
  max_latency_ms: number | null;
  avg_groundedness: number | null;
  grounded_rate: number | null;
  error?: string;
  samples: BackendSampleResult[];
}

export interface EvaluationReport {
  generated_at: string;
  embedding_backend: string;
  reranker_backend: string;
  retrieval: RetrievalMetrics;
  backends: BackendBenchmarkResult[];
  tests: TestSuiteSummary;
}

function round(val: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function percentile(values: number[], pct: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((pct / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

export async function runFullEvaluation(
  baseSettings: Settings,
  options?: { includeRemoteBackends?: boolean },
): Promise<EvaluationReport> {
  const includeRemote = options?.includeRemoteBackends ?? true;
  const tmpIndexDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rag-eval-index-'));
  const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rag-eval-upload-'));

  try {
    const evalSettings: Settings = {
      ...baseSettings,
      indexDir: tmpIndexDir,
      uploadDir: tmpUploadDir,
      llmBackend: 'extractive',
      chunkSizeTokens: Math.min(baseSettings.chunkSizeTokens, 350),
    };

    const service = new RagService(evalSettings);
    const sampleDir = path.join(process.cwd(), 'data', 'sample_docs');
    const files = ['benefits.txt', 'policies.md', 'onboarding.pdf'].map((filename) => ({
      filename,
      buffer: fs.readFileSync(path.join(sampleDir, filename)),
    }));
    await service.ingestFiles(files);

    // 1. Evaluate Retrieval Recall@K (K=1, 2, 3) before and after reranking
    const perQuery: RetrievalQueryResult[] = [];
    const latencies: number[] = [];

    for (const testCase of SAMPLE_EVAL_DATASET) {
      const start = performance.now();
      const rewritten = evalSettings.enableQueryRewrite
        ? heuristicRewrite(testCase.question)
        : testCase.question;
      const rawHits = service.vectorStore.search(rewritten, 3);
      const rerankedHits = service.reranker.rerank(rewritten, rawHits, 3);
      const elapsed = performance.now() - start;
      latencies.push(elapsed);

      const rawFiles = rawHits.map((h) => h.chunk.filename);
      const rerankedFiles = rerankedHits.map((h) => h.chunk.filename);
      const rawIdx = rawFiles.indexOf(testCase.expected_filename);
      const rerankedIdx = rerankedFiles.indexOf(testCase.expected_filename);

      const rawRank = rawIdx === -1 ? null : rawIdx + 1;
      const rerankedRank = rerankedIdx === -1 ? null : rerankedIdx + 1;

      perQuery.push({
        id: testCase.id,
        question: testCase.question,
        category: testCase.category,
        expected_filename: testCase.expected_filename,
        raw_rank: rawRank,
        reranked_rank: rerankedRank,
        top_raw_files: rawFiles,
        top_reranked_files: rerankedFiles,
        retrieval_latency_ms: round(elapsed, 2),
        hit_raw_at_1: rawRank !== null && rawRank <= 1,
        hit_raw_at_2: rawRank !== null && rawRank <= 2,
        hit_raw_at_3: rawRank !== null && rawRank <= 3,
        hit_reranked_at_1: rerankedRank !== null && rerankedRank <= 1,
        hit_reranked_at_2: rerankedRank !== null && rerankedRank <= 2,
        hit_reranked_at_3: rerankedRank !== null && rerankedRank <= 3,
      });
    }

    const n = perQuery.length;
    const rate = (predicate: (q: RetrievalQueryResult) => boolean) =>
      round(perQuery.filter(predicate).length / n, 3);
    const rawMrr = round(
      perQuery.reduce((acc, q) => acc + (q.raw_rank ? 1 / q.raw_rank : 0), 0) / n,
      3,
    );
    const rerankedMrr = round(
      perQuery.reduce((acc, q) => acc + (q.reranked_rank ? 1 / q.reranked_rank : 0), 0) / n,
      3,
    );

    const retrieval: RetrievalMetrics = {
      num_queries: n,
      num_documents: files.length,
      num_chunks: service.vectorStore.numChunks,
      raw_recall_at_1: rate((q) => q.hit_raw_at_1),
      raw_recall_at_2: rate((q) => q.hit_raw_at_2),
      raw_recall_at_3: rate((q) => q.hit_raw_at_3),
      raw_mrr: rawMrr,
      reranked_recall_at_1: rate((q) => q.hit_reranked_at_1),
      reranked_recall_at_2: rate((q) => q.hit_reranked_at_2),
      reranked_recall_at_3: rate((q) => q.hit_reranked_at_3),
      reranked_mrr: rerankedMrr,
      avg_retrieval_latency_ms: round(
        latencies.reduce((acc, v) => acc + v, 0) / latencies.length,
        2,
      ),
      p95_retrieval_latency_ms: round(percentile(latencies, 95), 2),
      per_query: perQuery,
    };

    // 2. Benchmark each supported LLM backend
    const probeQuestions = [
      'What is the daily meal reimbursement limit and receipt rule?',
      'What laptop model and specs do new hires receive?',
      'What is the 401(k) company match and vesting period?',
    ];

    const backends: BackendBenchmarkResult[] = [];
    for (const backendId of SUPPORTED_BACKENDS) {
      const configured =
        backendId === 'extractive'
          ? true
          : backendId === 'gemini'
            ? Boolean(baseSettings.geminiApiKey)
            : Boolean(baseSettings.groqApiKey);

      const modelName =
        backendId === 'extractive'
          ? 'extractive-fallback'
          : backendId === 'gemini'
            ? `gemini:${baseSettings.geminiModel}`
            : `groq:${baseSettings.groqModel}`;

      if (!configured || (backendId !== 'extractive' && !includeRemote)) {
        backends.push({
          backend_id: backendId,
          model_name: modelName,
          configured,
          status: 'not_configured',
          avg_latency_ms: null,
          min_latency_ms: null,
          max_latency_ms: null,
          avg_groundedness: null,
          grounded_rate: null,
          samples: [],
        });
        continue;
      }

      const client = createLlmClientByBackend(baseSettings, backendId);
      const workflow = new RagWorkflow(evalSettings, service.vectorStore, service.reranker, client);
      const samples: BackendSampleResult[] = [];
      let backendError: string | undefined;

      for (const question of probeQuestions) {
        const start = performance.now();
        try {
          const resp = await workflow.run(question, null, 3);
          samples.push({
            question,
            latency_ms: resp.latency_ms,
            groundedness_label: resp.groundedness.label,
            groundedness_score: resp.groundedness.score,
            retrieval_attempts: resp.retrieval_attempts,
            answer_preview: resp.answer.slice(0, 180),
            top_citation: resp.citations[0]?.filename ?? null,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          backendError = msg;
          samples.push({
            question,
            latency_ms: round(performance.now() - start, 1),
            error: msg,
          });
          // Fail fast on auth/key errors so we don't spam failed requests
          if (msg.includes('401') || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
            break;
          }
        }
      }

      const okSamples = samples.filter((s) => !s.error);
      if (okSamples.length === 0) {
        backends.push({
          backend_id: backendId,
          model_name: modelName,
          configured: true,
          status: 'error',
          avg_latency_ms: null,
          min_latency_ms: null,
          max_latency_ms: null,
          avg_groundedness: null,
          grounded_rate: null,
          error: backendError || 'All probe queries failed',
          samples,
        });
      } else {
        const latValues = okSamples.map((s) => s.latency_ms);
        const groundedScores = okSamples.map((s) => s.groundedness_score ?? 0);
        const groundedCount = okSamples.filter((s) => s.groundedness_label === 'grounded').length;

        backends.push({
          backend_id: backendId,
          model_name: modelName,
          configured: true,
          status: backendError ? 'error' : 'passed',
          avg_latency_ms: round(latValues.reduce((a, b) => a + b, 0) / latValues.length, 1),
          min_latency_ms: round(Math.min(...latValues), 1),
          max_latency_ms: round(Math.max(...latValues), 1),
          avg_groundedness: round(
            groundedScores.reduce((a, b) => a + b, 0) / groundedScores.length,
            3,
          ),
          grounded_rate: round(groundedCount / okSamples.length, 3),
          error: backendError,
          samples,
        });
      }
    }

    // 3. Run unit & integration test suite
    const tests = await runCoreTestSuite();

    return {
      generated_at: new Date().toISOString(),
      embedding_backend: service.embedder.name,
      reranker_backend: service.reranker.backend,
      retrieval,
      backends,
      tests,
    };
  } finally {
    fs.rmSync(tmpIndexDir, { recursive: true, force: true });
    fs.rmSync(tmpUploadDir, { recursive: true, force: true });
  }
}
