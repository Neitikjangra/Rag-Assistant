import { GoogleGenAI } from '@google/genai';
import type { Settings } from '../config.ts';

export const SYSTEM_PROMPT =
  'You are a careful, precise assistant that answers questions using ONLY the ' +
  'excerpts provided in the context below. Follow these rules strictly:\n' +
  '1. Base every claim in your answer on the provided context. Do not use outside ' +
  'knowledge.\n' +
  '2. If the context does not contain enough information to answer, say so plainly ' +
  'instead of guessing.\n' +
  '3. Where useful, refer to sources by their bracketed number, e.g. [1], [2].\n' +
  '4. Be concise and directly answer the question first before adding detail.';

export function buildUserPrompt(question: string, contextBlocks: string[]): string {
  const context =
    contextBlocks.length > 0 ? contextBlocks.join('\n\n') : '(no relevant context found)';
  return `Context:\n${context}\n\nQuestion: ${question}\n\nAnswer:`;
}

export interface LLMClient {
  readonly name: string;
  readonly isAvailable: boolean;
  generate(systemPrompt: string, userPrompt: string, maxTokens?: number): Promise<string>;
  stream(systemPrompt: string, userPrompt: string): AsyncGenerator<string, void, undefined>;
}

class GroqLLM implements LLMClient {
  public readonly name: string;
  public readonly isAvailable = true;
  private readonly model: string;
  private readonly apiKey: string;
  private readonly temperature: number;
  private readonly maxTokens: number;

  constructor(settings: Settings) {
    if (!settings.groqApiKey) {
      throw new Error('GROQ_API_KEY is not configured');
    }
    this.name = `groq:${settings.groqModel}`;
    this.model = settings.groqModel;
    this.apiKey = settings.groqApiKey;
    this.temperature = settings.llmTemperature;
    this.maxTokens = settings.llmMaxTokens;
  }

  public async generate(
    systemPrompt: string,
    userPrompt: string,
    maxTokens?: number,
  ): Promise<string> {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_completion_tokens: maxTokens || this.maxTokens,
        temperature: this.temperature,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Groq API error (${response.status}): ${errorBody}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content || '';
  }

  public async *stream(
    systemPrompt: string,
    userPrompt: string,
  ): AsyncGenerator<string, void, undefined> {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_completion_tokens: this.maxTokens,
        temperature: this.temperature,
        stream: true,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok || !response.body) {
      const errorBody = await response.text();
      throw new Error(`Groq API error (${response.status}): ${errorBody}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            yield delta;
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  }
}

class GeminiLLM implements LLMClient {
  public readonly name: string;
  public readonly isAvailable = true;
  private readonly model: string;
  private readonly ai: GoogleGenAI;

  constructor(settings: Settings) {
    if (!settings.geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured');
    }
    this.name = `gemini:${settings.geminiModel}`;
    this.model = settings.geminiModel;
    this.ai = new GoogleGenAI({
      apiKey: settings.geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }

  public async generate(systemPrompt: string, userPrompt: string): Promise<string> {
    const interaction = await this.ai.interactions.create({
      model: this.model,
      input: userPrompt,
      system_instruction: systemPrompt,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    return interaction.output_text || '';
  }

  public async *stream(
    systemPrompt: string,
    userPrompt: string,
  ): AsyncGenerator<string, void, undefined> {
    const stream = await this.ai.interactions.create({
      model: this.model,
      input: userPrompt,
      system_instruction: systemPrompt,
      generation_config: { thinking_level: 'low' },
      stream: true,
      store: false,
    });

    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        yield event.delta.text;
      }
    }
  }
}

export class ExtractiveLLM implements LLMClient {
  public readonly name = 'extractive-fallback';
  public readonly isAvailable = false;
  private readonly maxSentences = 5;

  public async generate(_systemPrompt: string, userPrompt: string): Promise<string> {
    const ctxMatch = userPrompt.match(/Context:\n([\s\S]*)\n\nQuestion:/);
    const qMatch = userPrompt.match(/Question:\s*([\s\S]*?)\n\nAnswer:/);
    const context = ctxMatch ? ctxMatch[1] : '';
    const question = (qMatch ? qMatch[1] : '').toLowerCase();

    if (!context.trim() || context.includes('(no relevant context found)')) {
      return "I don't have enough information in the ingested documents to answer this question.";
    }

    // Parse indexed blocks "[1] (source: file.pdf, page 1)\n<body>" cleanly
    const blocks = context
      .split(/\n{2,}(?=\[\d+\]\s*\(source:)/)
      .map((block) => {
        const header = block.match(/^\[(\d+)\]\s*\(source:[^)]+\)\s*/);
        const idx = header ? header[1] : '1';
        const body = header ? block.slice(header[0].length).trim() : block.trim();
        return { idx, body };
      })
      .filter((b) => b.body.length > 0);

    const stopWords = new Set([
      'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'which', 'are', 'was',
      'were', 'your', 'across', 'documents', 'document', 'files', 'file', 'about', 'list',
      'show', 'tell', 'give', 'summarize', 'summary', 'key', 'points', 'main', 'topics',
      'overview', 'how', 'when', 'where', 'who', 'can', 'does', 'should', 'into',
    ]);
    const keywords = Array.from(
      new Set(
        question
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3 && !stopWords.has(w)),
      ),
    );

    const candidates: Array<{ text: string; idx: string; score: number; order: number }> = [];
    let order = 0;
    for (const block of blocks) {
      const sentences = block.body
        .replace(/\s+/g, ' ')
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 18);

      const list = sentences.length > 0 ? sentences : [block.body.replace(/\s+/g, ' ').trim()];
      for (const s of list) {
        const lower = s.toLowerCase();
        let hits = 0;
        for (const kw of keywords) {
          if (lower.includes(kw)) hits += 1;
        }
        candidates.push({ text: s, idx: block.idx, score: hits, order });
        order += 1;
      }
    }

    if (candidates.length === 0) {
      return "I don't have enough information in the ingested documents to answer this question.";
    }

    // Rank by keyword hits when query is specific; keep original order for summaries
    const isSummary = keywords.length === 0 || /summarize|summary|overview|key points/.test(question);
    const ranked = isSummary
      ? candidates.slice(0, this.maxSentences)
      : [...candidates]
          .sort((a, b) => b.score - a.score || a.order - b.order)
          .slice(0, this.maxSentences)
          .sort((a, b) => a.order - b.order);

    const lines = ranked.map((c) => `${c.text} [${c.idx}]`);
    return lines.join('\n\n');
  }

  public async *stream(
    systemPrompt: string,
    userPrompt: string,
  ): AsyncGenerator<string, void, undefined> {
    const fullText = await this.generate(systemPrompt, userPrompt);
    yield fullText;
  }
}

export const SUPPORTED_BACKENDS = ['extractive', 'gemini', 'groq'] as const;
export type SupportedBackendId = (typeof SUPPORTED_BACKENDS)[number];

export function createLlmClientByBackend(
  settings: Settings,
  backend: SupportedBackendId,
): LLMClient {
  if (backend === 'groq') {
    return new GroqLLM(settings);
  }
  if (backend === 'gemini') {
    return new GeminiLLM(settings);
  }
  return new ExtractiveLLM();
}

export function getLlmClient(settings: Settings): LLMClient {
  const backend = settings.llmBackend;

  if ((backend === 'auto' || backend === 'groq') && settings.groqApiKey) {
    try {
      const client = new GroqLLM(settings);
      console.log(`Using LLM backend: ${client.name}`);
      return client;
    } catch (err) {
      if (backend === 'groq') throw err;
      console.warn('Groq backend unavailable:', err);
    }
  }

  if ((backend === 'auto' || backend === 'gemini') && settings.geminiApiKey) {
    try {
      const client = new GeminiLLM(settings);
      console.log(`Using LLM backend: ${client.name}`);
      return client;
    } catch (err) {
      if (backend === 'gemini') throw err;
      console.warn('Gemini backend unavailable:', err);
    }
  }

  const fallback = new ExtractiveLLM();
  console.log(`Using LLM backend: ${fallback.name} (no API key configured)`);
  return fallback;
}

export function getFallbackLlmChain(settings: Settings, primary: LLMClient): LLMClient[] {
  const chain: LLMClient[] = [primary];
  const seen = new Set<string>([primary.name]);

  if (settings.geminiApiKey) {
    const name = `gemini:${settings.geminiModel}`;
    if (!seen.has(name)) {
      try {
        chain.push(new GeminiLLM(settings));
        seen.add(name);
      } catch {
        // skip unavailable fallback
      }
    }
  }

  if (settings.groqApiKey) {
    const name = `groq:${settings.groqModel}`;
    if (!seen.has(name)) {
      try {
        chain.push(new GroqLLM(settings));
        seen.add(name);
      } catch {
        // skip unavailable fallback
      }
    }
  }

  if (!seen.has('extractive-fallback')) {
    chain.push(new ExtractiveLLM());
  }

  return chain;
}
