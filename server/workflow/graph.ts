import type { Settings } from '../config.ts';
import { checkGroundedness } from '../generation/groundedness.ts';
import {
  buildUserPrompt,
  getFallbackLlmChain,
  type LLMClient,
  SYSTEM_PROMPT,
} from '../generation/llm.ts';
import { heuristicRewrite, rewriteQuery } from '../retrieval/queryRewrite.ts';
import type { Reranker } from '../retrieval/reranker.ts';
import type { VectorStore } from '../retrieval/vectorStore.ts';
import {
  type Citation,
  getDisplayScore,
  type QueryResponse,
  type WorkflowState,
} from '../schemas.ts';
import { makeSnippet } from '../utils.ts';

export class RagWorkflow {
  private readonly settings: Settings;
  private readonly vectorStore: VectorStore;
  private readonly reranker: Reranker;
  private readonly llm: LLMClient;

  constructor(
    settings: Settings,
    vectorStore: VectorStore,
    reranker: Reranker,
    llm: LLMClient,
  ) {
    this.settings = settings;
    this.vectorStore = vectorStore;
    this.reranker = reranker;
    this.llm = llm;
  }

  private async nodeRewriteQuery(state: WorkflowState): Promise<void> {
    if (!this.settings.enableQueryRewrite) {
      state.rewritten_question = state.original_question;
      return;
    }
    const priorFailed = state.retrieval_attempts > 0;
    const rewritten = priorFailed
      ? await rewriteQuery(state.original_question, this.llm, true)
      : heuristicRewrite(state.original_question);
    state.rewritten_question = rewritten;
    state.trace.push({
      node: 'rewrite_query',
      rewritten,
      attempt: state.retrieval_attempts + 1,
    });
  }

  private nodeRetrieve(state: WorkflowState): void {
    const query = state.rewritten_question || state.original_question;
    const results = this.vectorStore.search(query, state.top_k, state.doc_ids);
    state.retrieved = results;
    state.retrieval_attempts += 1;
    state.trace.push({
      node: 'retrieve',
      num_results: results.length,
      query,
    });
  }

  private nodeRerank(state: WorkflowState): void {
    const query = state.rewritten_question || state.original_question;
    const reranked = this.reranker.rerank(query, state.retrieved, this.settings.rerankTopK);
    state.reranked = reranked;
    state.trace.push({
      node: 'rerank',
      backend: this.reranker.backend,
      kept: reranked.length,
    });
  }

  private async nodeGenerate(state: WorkflowState): Promise<void> {
    const contextBlocks = state.reranked.map((rc, i) => {
      const pageSuffix = rc.chunk.page_number ? `, page ${rc.chunk.page_number}` : '';
      return `[${i + 1}] (source: ${rc.chunk.filename}${pageSuffix})\n${rc.chunk.text}`;
    });
    const prompt = buildUserPrompt(state.original_question, contextBlocks);
    const chain = getFallbackLlmChain(this.settings, this.llm);
    let answer = '';
    let usedBackend = this.llm.name;

    for (const candidate of chain) {
      try {
        const result = (await candidate.generate(SYSTEM_PROMPT, prompt)).trim();
        if (result) {
          answer = result;
          usedBackend = candidate.name;
          break;
        }
      } catch (err) {
        console.warn(
          `LLM backend ${candidate.name} unavailable, falling back:`,
          err instanceof Error ? err.message.slice(0, 140) : 'unknown error',
        );
      }
    }

    state.answer = answer;
    state.trace.push({
      node: 'generate',
      llm_backend: usedBackend,
      answer_len: answer.length,
    });
  }

  private nodeCheckGroundedness(state: WorkflowState): void {
    const contextTexts = state.reranked.map((rc) => rc.chunk.text);
    const result = checkGroundedness(state.answer || '', contextTexts, this.settings);
    state.groundedness = result;
    state.trace.push({
      node: 'check_groundedness',
      label: result.label,
      score: result.score,
    });
  }

  private shouldRetry(state: WorkflowState): boolean {
    if (!state.groundedness) return false;
    const canRetry = state.retrieval_attempts <= this.settings.maxRetrievalRetries;
    const poorlyGrounded =
      state.groundedness.label === 'ungrounded' ||
      state.groundedness.score < this.settings.groundednessRetryThreshold;
    return poorlyGrounded && canRetry && this.vectorStore.numChunks > 0;
  }

  public async run(
    question: string,
    docIds?: string[] | null,
    topK?: number | null,
  ): Promise<QueryResponse> {
    const start = performance.now();
    const state: WorkflowState = {
      original_question: question,
      doc_ids: docIds ?? null,
      top_k: topK ?? this.settings.retrievalTopK,
      rewritten_question: null,
      retrieved: [],
      reranked: [],
      answer: null,
      groundedness: null,
      retrieval_attempts: 0,
      trace: [],
    };

    let retrievalLatencyUs = 0;
    while (true) {
      await this.nodeRewriteQuery(state);
      const retrieveStart = process.hrtime.bigint();
      this.nodeRetrieve(state);
      this.nodeRerank(state);
      retrievalLatencyUs += Math.max(
        1,
        Math.round(Number(process.hrtime.bigint() - retrieveStart) / 1000),
      );
      await this.nodeGenerate(state);
      this.nodeCheckGroundedness(state);

      if (!this.shouldRetry(state)) {
        break;
      }
      console.log(
        `Groundedness score ${state.groundedness?.score.toFixed(2)} below retry threshold; re-attempting retrieval (attempt ${state.retrieval_attempts + 1}).`,
      );
    }

    state.trace.push({ node: 'finalize' });

    const citations: Citation[] = state.reranked.map((rc) => ({
      chunk_id: rc.chunk.chunk_id,
      filename: rc.chunk.filename,
      page_number: rc.chunk.page_number,
      snippet: makeSnippet(rc.chunk.text),
      score: Math.round(getDisplayScore(rc) * 10000) / 10000,
    }));

    const latencyMs = Math.round((performance.now() - start) * 10) / 10;

    return {
      answer: state.answer || '',
      original_question: state.original_question,
      rewritten_question: state.rewritten_question,
      citations,
      groundedness: state.groundedness || {
        label: 'ungrounded',
        score: 0,
        unsupported_sentences: [],
      },
      retrieval_attempts: state.retrieval_attempts,
      embedding_backend: this.vectorStore.embedder.name,
      llm_backend: this.llm.name,
      latency_ms: latencyMs,
      retrieval_latency_us: retrievalLatencyUs,
    };
  }
}
