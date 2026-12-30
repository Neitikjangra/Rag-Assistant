import crypto from 'node:crypto';
import path from 'node:path';
import { extractText } from 'unpdf';
import type { DocumentType } from '../schemas.ts';

export const PDF_EXTRACTION_VERSION = 'unpdf-v1';

export interface PageText {
  text: string;
  pageNumber: number | null;
}

export class UnsupportedFileTypeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFileTypeError';
  }
}

export function inferDocType(filename: string): DocumentType {
  const suffix = path.extname(filename).toLowerCase().replace(/^\./, '');
  const mapping: Record<string, DocumentType> = {
    pdf: 'pdf',
    txt: 'txt',
    md: 'md',
    markdown: 'md',
  };
  const docType = mapping[suffix];
  if (!docType) {
    throw new UnsupportedFileTypeError(
      `Unsupported file type '.${suffix}'. Supported: pdf, txt, md`,
    );
  }
  return docType;
}

export function checksumBytes(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 16);
}

export function cleanText(text: string): string {
  return text
    .replace(/\u0000/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function stripMarkdownSyntax(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/^`+|`+$/g, ''))
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1');
}

async function loadPdf(buffer: Buffer, filename: string): Promise<PageText[]> {
  const { text } = await extractText(new Uint8Array(buffer), { mergePages: false });
  const rawPages = Array.isArray(text) ? text : [text];
  const pages: PageText[] = [];

  for (let i = 0; i < rawPages.length; i += 1) {
    const cleaned = cleanText(rawPages[i] || '');
    if (cleaned) {
      pages.push({ text: cleaned, pageNumber: i + 1 });
    }
  }

  if (pages.length === 0) {
    throw new Error(
      `No extractable text found in '${filename}'. It may be a scanned image PDF that requires OCR, which is out of scope for this ingestion step.`,
    );
  }

  return pages;
}

function loadTxt(buffer: Buffer, filename: string): PageText[] {
  const raw = buffer.toString('utf-8');
  const cleaned = cleanText(raw);
  if (!cleaned) {
    throw new Error(`'${filename}' is empty after cleaning.`);
  }
  return [{ text: cleaned, pageNumber: null }];
}

function loadMarkdown(buffer: Buffer, filename: string): PageText[] {
  const raw = buffer.toString('utf-8');
  const stripped = stripMarkdownSyntax(raw);
  const cleaned = cleanText(stripped);
  if (!cleaned) {
    throw new Error(`'${filename}' is empty after cleaning.`);
  }
  return [{ text: cleaned, pageNumber: null }];
}

export async function loadDocument(
  buffer: Buffer,
  filename: string,
  docType: DocumentType,
): Promise<PageText[]> {
  switch (docType) {
    case 'pdf':
      return loadPdf(buffer, filename);
    case 'txt':
      return loadTxt(buffer, filename);
    case 'md':
      return loadMarkdown(buffer, filename);
  }
}
