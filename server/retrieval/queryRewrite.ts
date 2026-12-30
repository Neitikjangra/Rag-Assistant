import type { LLMClient } from '../generation/llm.ts';

const FILLER_PATTERN = /\b(please|could you|can you|i was wondering|just|kind of|sort of|maybe)\b/gi;

// Longer/more specific patterns must be checked before shorter ones they overlap with
const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/(?<!\w)w\/o(?!\w)/gi, 'without'],
  [/(?<!\w)w\/(?!\w)/gi, 'with'],
  [/\bvs\.?\b/gi, 'versus'],
  [/\bre:\b/gi, 'regarding'],
  [/\betc\.?\b/gi, 'and so on'],
];

export function heuristicRewrite(question: string): string {
  let text = question;
  for (const [pattern, replacement] of ABBREVIATIONS) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(FILLER_PATTERN, '');
  text = text.replace(/\s{2,}/g, ' ').replace(/^[ ?.!,]+|[ ?.!,]+$/g, '');
  return text || question;
}

const REWRITE_SYSTEM_PROMPT =
  'You rewrite user questions into a single, concise, keyword-rich search ' +
  'query optimized for retrieving relevant passages from a document corpus. ' +
  'Preserve the original meaning and all entities/constraints. Do not answer ' +
  'the question. Output ONLY the rewritten query, nothing else.';

export async function rewriteQuery(
  question: string,
  llm: LLMClient | null,
  priorAttemptFailed = false,
): Promise<string> {
  if (!llm || !llm.isAvailable) {
    return heuristicRewrite(question);
  }

  try {
    const instruction = priorAttemptFailed
      ? `${question}\n\n(Note: a previous retrieval attempt for this question did not surface well-grounded results -- try a broader or differently phrased search query.)`
      : question;
    const rewritten = (await llm.generate(REWRITE_SYSTEM_PROMPT, instruction, 100)).trim();
    return rewritten || heuristicRewrite(question);
  } catch {
    return heuristicRewrite(question);
  }
}
