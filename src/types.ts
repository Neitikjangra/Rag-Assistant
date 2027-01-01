export type DocumentType = 'pdf' | 'txt' | 'md';

export interface DocumentMetadata {
  doc_id: string;
  filename: string;
  doc_type: DocumentType;
  num_pages: number | null;
  num_chunks: number;
  ingested_at: string;
  checksum: string;
}

export interface HealthResponse {
  status: string;
  embedding_backend: string;
  llm_backend: string;
  documents_indexed: number;
  chunks_indexed: number;
}

export interface DocumentListResponse {
  documents: DocumentMetadata[];
  total_chunks: number;
}

export interface IngestResponse {
  documents: DocumentMetadata[];
  total_chunks_indexed: number;
  embedding_backend: string;
  skipped_duplicates?: string[];
  failed_files?: Array<{ filename: string; error: string }>;
}

export interface DeleteDocumentResponse {
  doc_id: string;
  deleted: boolean;
  remaining_documents: number;
}

export interface Citation {
  chunk_id: string;
  filename: string;
  page_number: number | null;
  snippet: string;
  score: number;
}

export type GroundednessLabel = 'grounded' | 'partially_grounded' | 'ungrounded';

export interface GroundednessResult {
  label: GroundednessLabel;
  score: number;
  unsupported_sentences: string[];
}

export interface QueryResponse {
  answer: string;
  original_question: string;
  rewritten_question: string | null;
  citations: Citation[];
  groundedness: GroundednessResult;
  retrieval_attempts: number;
  embedding_backend: string;
  llm_backend: string;
  latency_ms: number;
  retrieval_latency_us?: number;
}

export interface StreamMetaEvent {
  rewritten_question: string;
  num_context_chunks: number;
  embedding_backend: string;
  llm_backend: string;
  citations?: Citation[];
  retrieval_latency_us?: number;
}

export interface StreamDoneEvent {
  answer: string;
  citations: Citation[];
  groundedness: GroundednessResult;
  latency_ms?: number;
  retrieval_latency_us?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  rewrittenQuestion?: string | null;
  numContextChunks?: number;
  embeddingBackend?: string;
  llmBackend?: string;
  groundedness?: GroundednessResult;
  citations?: Citation[];
  retrievalAttempts?: number;
  latencyMs?: number;
  retrievalLatencyUs?: number;
  isStreaming?: boolean;
  error?: string;
}

export type SupportedBackendId = 'extractive' | 'gemini' | 'groq';

export interface BackendInfo {
  id: SupportedBackendId;
  model: string;
  configured: boolean;
  active: boolean;
}

export interface RetrievalQueryResult {
  id: string;
  question: string;
  category: 'exact' | 'numeric' | 'paraphrase';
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

export interface TestCaseResult {
  suite: string;
  name: string;
  passed: boolean;
  duration_ms: number;
  error?: string;
}

export interface TestSuiteSummary {
  total: number;
  passed: number;
  failed: number;
  duration_ms: number;
  results: TestCaseResult[];
}

export interface CoreEvaluationReport {
  generated_at: string;
  embedding_backend: string;
  reranker_backend: string;
  retrieval: RetrievalMetrics;
  tests: TestSuiteSummary;
}

export interface EvaluationReport extends CoreEvaluationReport {
  backends: BackendBenchmarkResult[];
}
