import fs from 'node:fs';
import path from 'node:path';
import { getSettings, type Settings } from './config.ts';
import { TfidfEmbedder } from './embeddings/embedder.ts';
import {
  createLlmClientByBackend,
  getLlmClient,
  type LLMClient,
  SUPPORTED_BACKENDS,
  type SupportedBackendId,
} from './generation/llm.ts';
import { chunkPages } from './ingestion/chunking.ts';
import { checksumBytes, inferDocType, loadDocument } from './ingestion/loaders.ts';
import { Reranker } from './retrieval/reranker.ts';
import { VectorStore } from './retrieval/vectorStore.ts';
import type {
  Chunk,
  DeleteDocumentResponse,
  DocumentListResponse,
  DocumentMetadata,
  HealthResponse,
  IngestResponse,
  QueryResponse,
} from './schemas.ts';
import { RagWorkflow } from './workflow/graph.ts';

export class IngestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IngestionError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class RagService {
  public readonly settings: Settings;
  public readonly embedder: TfidfEmbedder;
  public readonly vectorStore: VectorStore;
  public readonly reranker: Reranker;
  public readonly llm: LLMClient;
  public readonly workflow: RagWorkflow;
  private documents: Map<string, DocumentMetadata>;

  constructor(settings?: Settings) {
    this.settings = settings || getSettings();
    this.embedder = new TfidfEmbedder(this.settings.tfidfDimensions);
    this.vectorStore = new VectorStore(this.embedder, this.settings.indexDir);
    this.vectorStore.load();
    this.reranker = new Reranker(this.settings);
    this.llm = getLlmClient(this.settings);
    this.workflow = new RagWorkflow(this.settings, this.vectorStore, this.reranker, this.llm);
    this.documents = this.rebuildDocumentIndex();
  }

  private rebuildDocumentIndex(): Map<string, DocumentMetadata> {
    const docs = new Map<string, DocumentMetadata>();
    for (const chunk of this.vectorStore.chunks) {
      const existing = docs.get(chunk.doc_id);
      if (!existing) {
        let docType: DocumentMetadata['doc_type'] = 'txt';
        try {
          docType = inferDocType(chunk.filename);
        } catch {
          docType = 'txt';
        }
        docs.set(chunk.doc_id, {
          doc_id: chunk.doc_id,
          filename: chunk.filename,
          doc_type: docType,
          num_pages: null,
          num_chunks: 1,
          ingested_at: new Date().toISOString(),
          checksum: chunk.doc_id,
        });
      } else {
        existing.num_chunks += 1;
      }
    }
    return docs;
  }

  public async ingestFiles(
    files: Array<{ filename: string; buffer: Buffer }>,
  ): Promise<IngestResponse> {
    const newDocs: DocumentMetadata[] = [];
    const allNewChunks: Chunk[] = [];

    for (const { filename, buffer } of files) {
      const safeName = path.basename(filename);
      const docType = inferDocType(safeName);
      const checksum = checksumBytes(buffer);

      const uploadPath = path.join(this.settings.uploadDir, safeName);
      fs.writeFileSync(uploadPath, buffer);

      let pages;
      try {
        pages = await loadDocument(buffer, safeName, docType);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new IngestionError(`${safeName}: ${message}`);
      }

      const docId = checksum;
      if (this.documents.has(docId)) {
        console.log(`Skipping re-ingestion of already-indexed file '${safeName}'.`);
        continue;
      }

      const chunks = chunkPages(pages, docId, safeName, this.settings);
      const metadata: DocumentMetadata = {
        doc_id: docId,
        filename: safeName,
        doc_type: docType,
        num_pages: docType === 'pdf' ? pages.length : null,
        num_chunks: chunks.length,
        ingested_at: new Date().toISOString(),
        checksum,
      };
      newDocs.push(metadata);
      allNewChunks.push(...chunks);
      this.documents.set(docId, metadata);
    }

    if (allNewChunks.length > 0) {
      this.vectorStore.addChunks(allNewChunks);
      this.vectorStore.save();
    }

    return {
      documents: newDocs,
      total_chunks_indexed: allNewChunks.length,
      embedding_backend: this.embedder.name,
    };
  }

  public resolveLlm(backendOverride?: SupportedBackendId | null): LLMClient {
    if (!backendOverride) {
      return this.llm;
    }
    return createLlmClientByBackend(this.settings, backendOverride);
  }

  public getSupportedBackends(): Array<{
    id: SupportedBackendId;
    model: string;
    configured: boolean;
    active: boolean;
  }> {
    return SUPPORTED_BACKENDS.map((id) => {
      const model =
        id === 'extractive'
          ? 'extractive-fallback'
          : id === 'gemini'
            ? `gemini:${this.settings.geminiModel}`
            : `groq:${this.settings.groqModel}`;
      const configured =
        id === 'extractive'
          ? true
          : id === 'gemini'
            ? Boolean(this.settings.geminiApiKey)
            : Boolean(this.settings.groqApiKey);
      return {
        id,
        model,
        configured,
        active: this.llm.name === model,
      };
    });
  }

  public async query(
    question: string,
    docIds?: string[] | null,
    topK?: number | null,
    backendOverride?: SupportedBackendId | null,
  ): Promise<QueryResponse> {
    if (docIds && docIds.length > 0) {
      const unknown = docIds.filter((id) => !this.documents.has(id)).sort();
      if (unknown.length > 0) {
        throw new Error(`Unknown doc_ids: ${JSON.stringify(unknown)}`);
      }
    }
    if (backendOverride) {
      const llm = this.resolveLlm(backendOverride);
      const wf = new RagWorkflow(this.settings, this.vectorStore, this.reranker, llm);
      return wf.run(question, docIds, topK);
    }
    return this.workflow.run(question, docIds, topK);
  }

  public listDocuments(): DocumentListResponse {
    return {
      documents: Array.from(this.documents.values()),
      total_chunks: this.vectorStore.numChunks,
    };
  }

  public deleteDocument(docId: string): DeleteDocumentResponse {
    if (!this.documents.has(docId)) {
      throw new NotFoundError(`Not found: '${docId}'`);
    }
    const removed = this.vectorStore.deleteDocument(docId);
    this.documents.delete(docId);
    this.vectorStore.save();
    return {
      doc_id: docId,
      deleted: removed > 0,
      remaining_documents: this.documents.size,
    };
  }

  public health(): HealthResponse {
    return {
      status: 'ok',
      embedding_backend: this.embedder.name,
      llm_backend: this.llm.name,
      documents_indexed: this.documents.size,
      chunks_indexed: this.vectorStore.numChunks,
    };
  }
}
