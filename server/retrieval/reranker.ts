import type { Settings } from '../config.ts';
import type { RetrievedChunk } from '../schemas.ts';

const WORD_RE = /[a-z0-9]+/g;

function tokenize(text: string): Set<string> {
  return new Set(text.toLowerCase().match(WORD_RE) || []);
}

export function heuristicScore(query: string, text: string): number {
  const queryTokens = tokenize(query);
  if (queryTokens.size === 0) return 0;

  const textTokens = tokenize(text);
  let overlapCount = 0;
  for (const t of queryTokens) {
    if (textTokens.has(t)) overlapCount += 1;
  }
  const overlap = overlapCount / queryTokens.size;
  const trimmedQuery = query.toLowerCase().trim();
  const phraseBonus = trimmedQuery && text.toLowerCase().includes(trimmedQuery) ? 0.15 : 0;
  return Math.min(1, overlap + phraseBonus);
}

export class Reranker {
  public readonly backend = 'heuristic-lexical';
  private readonly settings: Settings;

  constructor(settings: Settings) {
    this.settings = settings;
  }

  public rerank(query: string, candidates: RetrievedChunk[], topN: number): RetrievedChunk[] {
    if (candidates.length === 0) return [];
    const limit = topN || this.settings.rerankTopK;

    const scored = candidates.map((c) => {
      const lexical = heuristicScore(query, c.chunk.text);
      const blended = 0.6 * lexical + 0.4 * c.similarity_score;
      return {
        ...c,
        rerank_score: blended,
      };
    });

    scored.sort((a, b) => (b.rerank_score ?? 0) - (a.rerank_score ?? 0));
    return scored.slice(0, limit);
  }
}
