import fs from 'node:fs';
import path from 'node:path';
import { cosineDot, TfidfEmbedder, type TfIdfState } from '../embeddings/embedder.ts';
import { PDF_EXTRACTION_VERSION } from '../ingestion/loaders.ts';
import type { Chunk, RetrievedChunk } from '../schemas.ts';

interface PersistedStore {
  embedder_name: string;
  dimensions: number;
  pdf_extraction_version: string;
  embedder_state: TfIdfState;
  chunks: Chunk[];
}

export class VectorStore {
  public readonly embedder: TfidfEmbedder;
  public readonly indexDir: string;
  public chunks: Chunk[] = [];
  private vectors: Array<Record<string, number>> = [];

  constructor(embedder: TfidfEmbedder, indexDir: string) {
    this.embedder = embedder;
    this.indexDir = indexDir;
    try {
      fs.mkdirSync(this.indexDir, { recursive: true });
    } catch {
      // Keep running in memory if index directory is not writable
    }
  }

  public get numChunks(): number {
    return this.chunks.length;
  }

  public get docIds(): Set<string> {
    return new Set(this.chunks.map((c) => c.doc_id));
  }

  public getChunksForDoc(docId: string): Chunk[] {
    return this.chunks.filter((c) => c.doc_id === docId);
  }

  public addChunks(newChunks: Chunk[]): void {
    if (newChunks.length === 0) return;
    this.chunks.push(...newChunks);
    const corpus = this.chunks.map((c) => c.text);
    this.embedder.fit(corpus);
    this.vectors = this.embedder.encode(corpus);
  }

  public deleteDocument(docId: string): number {
    const remaining = this.chunks.filter((c) => c.doc_id !== docId);
    const removed = this.chunks.length - remaining.length;
    this.chunks = remaining;

    if (this.chunks.length === 0) {
      this.vectors = [];
      return removed;
    }

    const corpus = this.chunks.map((c) => c.text);
    this.embedder.fit(corpus);
    this.vectors = this.embedder.encode(corpus);
    return removed;
  }

  public clear(): number {
    const removed = this.chunks.length;
    this.chunks = [];
    this.vectors = [];
    return removed;
  }

  public search(query: string, topK: number, docIds?: string[] | null): RetrievedChunk[] {
    if (this.numChunks === 0) return [];
    const queryVec = this.embedder.encodeOne(query);
    const docIdFilter = docIds && docIds.length > 0 ? new Set(docIds) : null;

    const scored: Array<{ idx: number; score: number }> = [];
    for (let i = 0; i < this.chunks.length; i += 1) {
      const score = cosineDot(queryVec, this.vectors[i]);
      scored.push({ idx: i, score });
    }
    scored.sort((a, b) => b.score - a.score);

    const fetchK = Math.min(this.numChunks, docIdFilter ? topK * 6 : topK);
    const results: RetrievedChunk[] = [];
    for (let i = 0; i < scored.length && i < fetchK; i += 1) {
      const { idx, score } = scored[i];
      const chunk = this.chunks[idx];
      if (docIdFilter && !docIdFilter.has(chunk.doc_id)) {
        continue;
      }
      results.push({
        chunk,
        similarity_score: score,
        rerank_score: null,
      });
      if (results.length >= topK) {
        break;
      }
    }

    return results;
  }

  private get storePath(): string {
    return path.join(this.indexDir, 'store.json');
  }

  public save(): void {
    const payload: PersistedStore = {
      embedder_name: this.embedder.name,
      dimensions: this.embedder.dimensions,
      pdf_extraction_version: PDF_EXTRACTION_VERSION,
      embedder_state: this.embedder.getState(),
      chunks: this.chunks,
    };
    try {
      fs.mkdirSync(this.indexDir, { recursive: true });
      fs.writeFileSync(this.storePath, JSON.stringify(payload), 'utf-8');
    } catch (err) {
      console.warn('Could not persist vector store to disk; continuing in memory.', err instanceof Error ? err.message : '');
    }
  }

  public load(): boolean {
    if (!fs.existsSync(this.storePath)) {
      return false;
    }
    try {
      const raw = fs.readFileSync(this.storePath, 'utf-8');
      const data = JSON.parse(raw) as PersistedStore;
      if (data.pdf_extraction_version !== PDF_EXTRACTION_VERSION) {
        return false;
      }
      this.chunks = Array.isArray(data.chunks) ? data.chunks : [];
      if (this.chunks.length > 0) {
        if (data.embedder_state?.fitted) {
          this.embedder.loadState(data.embedder_state);
        } else {
          this.embedder.fit(this.chunks.map((c) => c.text));
        }
        this.vectors = this.embedder.encode(this.chunks.map((c) => c.text));
      } else {
        this.vectors = [];
      }
      return true;
    } catch {
      return false;
    }
  }
}
