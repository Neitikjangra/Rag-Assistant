import type { Settings } from '../config.ts';
import type { GroundednessLabel, GroundednessResult } from '../schemas.ts';
import { ENGLISH_STOP_WORDS } from '../utils.ts';

const WORD_RE = /[a-z0-9]+/g;

function tokenize(text: string): Set<string> {
  const tokens = text.toLowerCase().match(WORD_RE) || [];
  return new Set(tokens.filter((t) => !ENGLISH_STOP_WORDS.has(t)));
}

function sentenceSplit(text: string): string[] {
  return text
    .replace(/\[\d+\]/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !(s.startsWith('(') && s.endsWith(')')));
}

const HEDGE_PHRASES = [
  "don't have enough information",
  'does not contain enough information',
  'not enough information',
  'cannot answer',
  "i don't know",
];

export function checkGroundedness(
  answer: string,
  contextTexts: string[],
  settings: Settings,
): GroundednessResult {
  const lowerAnswer = answer.toLowerCase();
  if (HEDGE_PHRASES.some((phrase) => lowerAnswer.includes(phrase))) {
    return {
      label: 'grounded',
      score: 1.0,
      unsupported_sentences: [],
    };
  }

  const contextTokens = tokenize(contextTexts.join(' '));
  const sentences = sentenceSplit(answer);
  if (sentences.length === 0) {
    return {
      label: 'ungrounded',
      score: 0.0,
      unsupported_sentences: [],
    };
  }

  const unsupported: string[] = [];
  const sentenceScores: number[] = [];

  for (const sentence of sentences) {
    const tokens = tokenize(sentence);
    if (tokens.size === 0) continue;

    let overlapCount = 0;
    for (const t of tokens) {
      if (contextTokens.has(t)) overlapCount += 1;
    }
    const overlap = overlapCount / tokens.size;
    sentenceScores.push(overlap);
    if (overlap < settings.groundednessMinOverlap) {
      unsupported.push(sentence);
    }
  }

  const score =
    sentenceScores.length > 0
      ? sentenceScores.reduce((acc, s) => acc + s, 0) / sentenceScores.length
      : 0;
  const unsupportedRatio = unsupported.length / sentences.length;

  let label: GroundednessLabel;
  if (unsupportedRatio === 0) {
    label = 'grounded';
  } else if (unsupportedRatio < 1.0) {
    label = 'partially_grounded';
  } else {
    label = 'ungrounded';
  }

  return {
    label,
    score: Math.round(score * 1000) / 1000,
    unsupported_sentences: unsupported,
  };
}
