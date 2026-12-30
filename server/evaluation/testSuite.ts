import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSettings } from '../config.ts';
import { cosineDot, TfidfEmbedder } from '../embeddings/embedder.ts';
import { checkGroundedness } from '../generation/groundedness.ts';
import { ExtractiveLLM } from '../generation/llm.ts';
import { chunkPages } from '../ingestion/chunking.ts';
import {
  checksumBytes,
  inferDocType,
  loadDocument,
  UnsupportedFileTypeError,
} from '../ingestion/loaders.ts';
import { heuristicRewrite } from '../retrieval/queryRewrite.ts';
import { heuristicScore, Reranker } from '../retrieval/reranker.ts';
import { VectorStore } from '../retrieval/vectorStore.ts';
import { makeSnippet } from '../utils.ts';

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

export async function runCoreTestSuite(): Promise<TestSuiteSummary> {
  const results: TestCaseResult[] = [];
  const suiteStart = performance.now();

  const runCase = async (suite: string, name: string, fn: () => void | Promise<void>) => {
    const start = performance.now();
    try {
      await fn();
      results.push({
        suite,
        name,
        passed: true,
        duration_ms: Math.round((performance.now() - start) * 100) / 100,
      });
    } catch (err) {
      results.push({
        suite,
        name,
        passed: false,
        duration_ms: Math.round((performance.now() - start) * 100) / 100,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const settings = getSettings();
  const sampleDir = path.join(process.cwd(), 'data', 'sample_docs');

  // --- Loaders ---
  await runCase('loaders', 'infers pdf, txt, and md doc types', () => {
    assert.equal(inferDocType('guide.pdf'), 'pdf');
    assert.equal(inferDocType('notes.txt'), 'txt');
    assert.equal(inferDocType('policy.md'), 'md');
    assert.equal(inferDocType('README.markdown'), 'md');
    assert.throws(() => inferDocType('archive.zip'), UnsupportedFileTypeError);
  });

  await runCase('loaders', 'loads benefits.txt, policies.md, and onboarding.pdf', async () => {
    const txt = await loadDocument(
      fs.readFileSync(path.join(sampleDir, 'benefits.txt')),
      'benefits.txt',
      'txt',
    );
    assert.ok(txt[0].text.includes('401(k)'));
    assert.equal(txt[0].pageNumber, null);

    const md = await loadDocument(
      fs.readFileSync(path.join(sampleDir, 'policies.md')),
      'policies.md',
      'md',
    );
    assert.ok(md[0].text.includes('Meal Reimbursement'));
    assert.ok(!md[0].text.includes('## '));

    const pdf = await loadDocument(
      fs.readFileSync(path.join(sampleDir, 'onboarding.pdf')),
      'onboarding.pdf',
      'pdf',
    );
    assert.ok(pdf.length >= 1);
    assert.equal(pdf[0].pageNumber, 1);
    assert.ok(pdf[0].text.includes('Acme UltraBook 14'));
  });

  await runCase('loaders', 'computes deterministic 16-char sha256 checksum', () => {
    const a = checksumBytes(Buffer.from('hello world'));
    const b = checksumBytes(Buffer.from('hello world'));
    const c = checksumBytes(Buffer.from('different'));
    assert.equal(a.length, 16);
    assert.equal(a, b);
    assert.notEqual(a, c);
  });

  // --- Chunking ---
  await runCase('chunking', 'splits oversized text within token budget and preserves pages', () => {
    const longParagraph = Array.from(
      { length: 80 },
      (_, i) => `Sentence number ${i + 1} describes Acme policy details clearly.`,
    ).join(' ');
    const customSettings = {
      ...settings,
      chunkSizeTokens: 100,
      chunkOverlapTokens: 20,
      minChunkTokens: 10,
    };
    const chunks = chunkPages(
      [
        { text: longParagraph, pageNumber: 1 },
        { text: 'Second page short summary.', pageNumber: 2 },
      ],
      'doc-1',
      'test.pdf',
      customSettings,
    );
    assert.ok(chunks.length >= 3);
    assert.equal(chunks[chunks.length - 1].page_number, 2);
    assert.ok(chunks.every((c) => c.text.trim().length > 0));
  });

  await runCase('chunking', 'merges tiny trailing fragment on same page', () => {
    const customSettings = {
      ...settings,
      chunkSizeTokens: 40,
      chunkOverlapTokens: 0,
      minChunkTokens: 25,
    };
    const p1 = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi.';
    const p2 = 'Tiny tail.';
    const chunks = chunkPages(
      [{ text: `${p1}\n\n${p2}`, pageNumber: 1 }],
      'doc-2',
      'notes.txt',
      customSettings,
    );
    assert.equal(chunks.length, 1);
    assert.ok(chunks[0].text.includes('Tiny tail.'));
  });

  // --- Embeddings ---
  await runCase('embeddings', 'fits TF-IDF vectorizer and produces L2-normalized vectors', () => {
    const embedder = new TfidfEmbedder(128);
    assert.throws(() => embedder.encodeOne('before fit'));
    embedder.fit([
      'health insurance benefits and wellness reimbursement',
      'corporate travel flights and meal expense policy',
      'onboarding laptop vacation days remote work',
    ]);
    const v1 = embedder.encodeOne('health insurance wellness');
    const v2 = embedder.encodeOne('corporate travel flights');
    const selfDot = cosineDot(v1, v1);
    const crossDot = cosineDot(v1, v2);
    assert.ok(Math.abs(selfDot - 1.0) < 1e-6);
    assert.ok(selfDot > crossDot);
  });

  // --- Vector Store ---
  await runCase('vector_store', 'supports add, search, doc-scoped filter, persistence, and delete', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rag-vs-test-'));
    try {
      const embedder = new TfidfEmbedder(128);
      const store = new VectorStore(embedder, tmpDir);
      store.addChunks([
        {
          chunk_id: 'c1',
          doc_id: 'd1',
          filename: 'benefits.txt',
          text: 'Health insurance and 401k retirement match of four percent.',
          chunk_index: 0,
          page_number: null,
          token_count: 9,
        },
        {
          chunk_id: 'c2',
          doc_id: 'd2',
          filename: 'policies.md',
          text: 'Meals reimbursed up to $75 per day with receipts over $25.',
          chunk_index: 0,
          page_number: null,
          token_count: 11,
        },
      ]);

      const allHits = store.search('meal reimbursement receipts', 2);
      assert.equal(allHits[0].chunk.doc_id, 'd2');

      const scopedHits = store.search('meal reimbursement receipts', 2, ['d1']);
      assert.equal(scopedHits.length, 1);
      assert.equal(scopedHits[0].chunk.doc_id, 'd1');

      store.save();
      const reloaded = new VectorStore(new TfidfEmbedder(128), tmpDir);
      assert.equal(reloaded.load(), true);
      assert.equal(reloaded.numChunks, 2);

      const removed = reloaded.deleteDocument('d1');
      assert.equal(removed, 1);
      assert.equal(reloaded.numChunks, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  // --- Retrieval Helpers ---
  await runCase('retrieval_helpers', 'expands w/o before w/ and strips filler words', () => {
    const rewritten = heuristicRewrite('Please could you explain remote work w/o approval w/ manager?');
    assert.match(rewritten, /\bwithout approval\b/);
    assert.match(rewritten, /\bwith manager\b/);
    assert.doesNotMatch(rewritten, /\bwitho\b/);
    assert.ok(!rewritten.toLowerCase().includes('please'));
    assert.ok(!rewritten.toLowerCase().includes('could you'));
  });

  await runCase('retrieval_helpers', 'reranker promotes exact phrase matches', () => {
    const reranker = new Reranker(settings);
    const exact = heuristicScore('meal reimbursement', 'Annual meal reimbursement limit is $75.');
    const partial = heuristicScore('meal reimbursement', 'Annual meal allowance is provided.');
    assert.ok(exact > partial);

    const ranked = reranker.rerank(
      'meal reimbursement',
      [
        {
          chunk: {
            chunk_id: 'a',
            doc_id: 'd1',
            filename: 'a.txt',
            text: 'Meal allowance is provided daily.',
            chunk_index: 0,
            page_number: null,
            token_count: 5,
          },
          similarity_score: 0.5,
          rerank_score: null,
        },
        {
          chunk: {
            chunk_id: 'b',
            doc_id: 'd2',
            filename: 'b.txt',
            text: 'Meal reimbursement is up to $75 per day.',
            chunk_index: 0,
            page_number: null,
            token_count: 8,
          },
          similarity_score: 0.45,
          rerank_score: null,
        },
      ],
      2,
    );
    assert.equal(ranked[0].chunk.chunk_id, 'b');
  });

  // --- Groundedness & Extractive Fallback ---
  await runCase('groundedness', 'scores supported, unsupported, and hedged answers accurately', () => {
    const context = ['Meals during business travel are reimbursed up to $75 per day.'];
    const supported = checkGroundedness(
      'Meals during business travel are reimbursed up to $75 per day.',
      context,
      settings,
    );
    assert.equal(supported.label, 'grounded');
    assert.ok(supported.score >= 0.8);

    const hallucinated = checkGroundedness(
      'Quantum teleportation rockets depart Jupiter every Tuesday.',
      context,
      settings,
    );
    assert.equal(hallucinated.label, 'ungrounded');
    assert.equal(hallucinated.unsupported_sentences.length, 1);

    const hedged = checkGroundedness(
      "I don't have enough information in the ingested documents to answer this question.",
      context,
      settings,
    );
    assert.equal(hedged.label, 'grounded');
    assert.equal(hedged.score, 1.0);
  });

  await runCase('generation', 'extractive fallback extracts verbatim context and handles empty context', async () => {
    const llm = new ExtractiveLLM();
    const emptyRes = await llm.generate(
      '',
      'Context:\n(no relevant context found)\n\nQuestion: test?\n\nAnswer:',
    );
    assert.ok(emptyRes.includes("don't have enough information"));

    const hitRes = await llm.generate(
      '',
      'Context:\n[1] (source: benefits.txt)\nHealth insurance coverage begins on the first day of employment.\n\nQuestion: When does health insurance begin?\n\nAnswer:',
    );
    assert.ok(hitRes.includes('Health insurance coverage begins'));
  });

  await runCase('utils', 'makeSnippet avoids cutting mid-word or mid-sentence', () => {
    const text =
      'First complete sentence ends neatly here. Second sentence continues with extra words that extend well past the cutoff limit.';
    const snippet = makeSnippet(text, 70);
    assert.ok(snippet.endsWith('.') || snippet.endsWith('\u2026'));
    assert.ok(snippet.length <= 71);
  });

  const passed = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    duration_ms: Math.round((performance.now() - suiteStart) * 100) / 100,
    results,
  };
}
