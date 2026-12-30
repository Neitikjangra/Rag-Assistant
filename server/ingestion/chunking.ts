import type { Settings } from '../config.ts';
import type { Chunk } from '../schemas.ts';
import { newId } from '../utils.ts';
import type { PageText } from './loaders.ts';

const PARAGRAPH_SPLIT_RE = /\n\s*\n+/;
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+/;
const CLAUSE_SPLIT_RE = /(?<=[,;:])\s+/;

function countTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function splitParagraphs(page: PageText): Array<{ text: string; pageNumber: number | null }> {
  return page.text
    .split(PARAGRAPH_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((text) => ({ text, pageNumber: page.pageNumber }));
}

function splitSentences(text: string): string[] {
  return text
    .split(SENTENCE_SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitClauses(text: string): string[] {
  return text
    .split(CLAUSE_SPLIT_RE)
    .map((c) => c.trim())
    .filter(Boolean);
}

function hardSplit(text: string, maxTokens: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxTokens) {
    return [text.trim()];
  }

  const pieces: string[] = [];
  let current: string[] = [];

  for (const word of words) {
    current.push(word);
    if (current.length >= maxTokens) {
      pieces.push(current.join(' '));
      current = [];
    }
  }

  if (current.length > 0) {
    pieces.push(current.join(' '));
  }

  return pieces;
}

function splitOversizedText(text: string, maxTokens: number): string[] {
  if (countTokens(text) <= maxTokens) {
    return [text.trim()];
  }

  const sentences = splitSentences(text);
  if (sentences.length > 1) {
    const pieces: string[] = [];
    for (const sentence of sentences) {
      if (countTokens(sentence) <= maxTokens) {
        pieces.push(sentence);
      } else {
        pieces.push(...splitOversizedText(sentence, maxTokens));
      }
    }
    return pieces;
  }

  const clauses = splitClauses(text);
  if (clauses.length > 1) {
    const pieces: string[] = [];
    for (const clause of clauses) {
      if (countTokens(clause) <= maxTokens) {
        pieces.push(clause);
      } else {
        pieces.push(...hardSplit(clause, maxTokens));
      }
    }
    return pieces;
  }

  return hardSplit(text, maxTokens);
}

function sentenceOverlap(text: string, overlapTokens: number): string {
  if (overlapTokens <= 0) return '';
  const sentences = splitSentences(text);
  if (sentences.length === 0) return '';

  const selected: string[] = [];
  let total = 0;

  for (let i = sentences.length - 1; i >= 0; i -= 1) {
    const sentence = sentences[i];
    const sentenceTokens = countTokens(sentence);
    if (total + sentenceTokens > overlapTokens) {
      break;
    }
    selected.unshift(sentence);
    total += sentenceTokens;
  }

  return selected.join(' ').trim();
}

export function chunkPages(
  pages: PageText[],
  docId: string,
  filename: string,
  settings: Settings,
): Chunk[] {
  const chunks: Chunk[] = [];
  let buffer: string[] = [];
  let bufferTokens = 0;
  let bufferPage: number | null = null;
  let chunkIndex = 0;

  const flush = (): string => {
    if (buffer.length === 0) return '';
    const text = buffer.join('\n\n').trim();
    if (!text) {
      buffer = [];
      bufferTokens = 0;
      return '';
    }

    const canMerge =
      chunks.length > 0 &&
      chunks[chunks.length - 1].page_number === bufferPage &&
      countTokens(text) < settings.minChunkTokens;

    if (canMerge) {
      const previous = chunks[chunks.length - 1];
      const mergedText = `${previous.text}\n\n${text}`;
      chunks[chunks.length - 1] = {
        ...previous,
        text: mergedText,
        token_count: countTokens(mergedText),
      };
    } else {
      chunks.push({
        chunk_id: newId(),
        doc_id: docId,
        filename,
        text,
        chunk_index: chunkIndex,
        page_number: bufferPage,
        token_count: countTokens(text),
      });
      chunkIndex += 1;
    }

    buffer = [];
    bufferTokens = 0;
    return text;
  };

  for (const page of pages) {
    for (const span of splitParagraphs(page)) {
      const pieces = splitOversizedText(span.text, settings.chunkSizeTokens);
      for (const rawPiece of pieces) {
        const piece = rawPiece.trim();
        if (!piece) continue;

        const pieceTokens = countTokens(piece);
        if (buffer.length > 0 && bufferTokens + pieceTokens > settings.chunkSizeTokens) {
          const previousText = flush();
          const seed = sentenceOverlap(previousText, settings.chunkOverlapTokens);
          if (seed) {
            buffer = [seed];
            bufferTokens = countTokens(seed);
          }
          bufferPage = span.pageNumber;
        }

        buffer.push(piece);
        bufferTokens += pieceTokens;
        if (bufferPage === null) {
          bufferPage = span.pageNumber;
        }
      }
    }

    flush();
    bufferPage = null;
  }

  flush();
  return chunks;
}
