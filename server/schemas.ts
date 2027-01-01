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

export interface Chunk {
  chunk_id: string;
  doc_id: string;
  filename: string;
  text: string;
  chunk_index: number;
  page_number: number | null;
  token_count: number;
}

export interface IngestResponse {
  documents: DocumentMetadata[];
  total_chunks_indexed: number;
  embedding_backend: string;
  skipped_duplicates?: string[];
  failed_files?: Array<{ filename: string; error: string }>;
}

export interface DocumentListResponse {
  documents: DocumentMetadata[];
  total_chunks: number;
}

export interface DeleteDocumentResponse {
  doc_id: string;
  deleted: boolean;
  remaining_documents: number;
}

export interface RetrievedChunk {
  chunk: Chunk;
  similarity_score: number;
  rerank_score: number | null;
}

export function getDisplayScore(rc: RetrievedChunk): number {
  return rc.rerank_score !== null && rc.rerank_score !== undefined
    ? rc.rerank_score
    : rc.similarity_score;
}

export interface Citation {
  chunk_id: string;
  filename: string;
  page_number: number | null;
  snippet: string;
  score: number;
}

export interface QueryRequest {
  question: string;
  doc_ids?: string[] | null;
  top_k?: number | null;
  stream?: boolean;
  llm_backend?: 'extractive' | 'gemini' | 'groq' | null;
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

export interface HealthResponse {
  status: string;
  embedding_backend: string;
  llm_backend: string;
  documents_indexed: number;
  chunks_indexed: number;
}

export interface ErrorResponse {
  detail: string;
  error_type?: string | null;
}

export interface WorkflowState {
  original_question: string;
  doc_ids: string[] | null;
  top_k: number;
  rewritten_question: string | null;
  retrieved: RetrievedChunk[];
  reranked: RetrievedChunk[];
  answer: string | null;
  groundedness: GroundednessResult | null;
  retrieval_attempts: number;
  trace: Array<Record<string, unknown>>;
}
