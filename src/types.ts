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
}

export interface StreamMetaEvent {
  rewritten_question: string;
  num_context_chunks: number;
  embedding_backend: string;
  llm_backend: string;
}

export interface StreamDoneEvent {
  answer: string;
  citations: Citation[];
  groundedness: GroundednessResult;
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
  isStreaming?: boolean;
  error?: string;
}
