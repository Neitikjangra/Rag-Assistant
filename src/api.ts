import type {
  DeleteDocumentResponse,
  DocumentListResponse,
  HealthResponse,
  IngestResponse,
  QueryResponse,
  StreamDoneEvent,
  StreamMetaEvent,
} from './types';

const API_URL = '/api/v1';

async function parseError(res: Response): Promise<string> {
  const text = await res.text();
  try {
    const json = JSON.parse(text) as { detail?: string };
    return json.detail || text;
  } catch {
    return text || `Request failed with status ${res.status}`;
  }
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_URL}/health`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchDocuments(): Promise<DocumentListResponse> {
  const res = await fetch(`${API_URL}/documents`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function ingestFiles(files: File[]): Promise<IngestResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }
  const res = await fetch(`${API_URL}/ingest`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteDocument(docId: string): Promise<DeleteDocumentResponse> {
  const res = await fetch(`${API_URL}/documents/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function queryDocuments(
  question: string,
  docIds: string[] | null,
): Promise<QueryResponse> {
  const res = await fetch(`${API_URL}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, doc_ids: docIds }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export interface StreamCallbacks {
  onMeta: (data: StreamMetaEvent) => void;
  onToken: (text: string) => void;
  onDone: (data: StreamDoneEvent) => void;
  onError: (detail: string) => void;
}

export async function streamQuery(
  question: string,
  docIds: string[] | null,
  callbacks: StreamCallbacks,
): Promise<void> {
  const res = await fetch(`${API_URL}/query/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, doc_ids: docIds }),
  });

  if (!res.ok || !res.body) {
    throw new Error(await parseError(res));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent: string | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        currentEvent = null;
        continue;
      }
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const payload = JSON.parse(line.slice(5).trim());
        if (currentEvent === 'meta') {
          callbacks.onMeta(payload as StreamMetaEvent);
        } else if (currentEvent === 'token') {
          callbacks.onToken((payload as { text: string }).text);
        } else if (currentEvent === 'done') {
          callbacks.onDone(payload as StreamDoneEvent);
        } else if (currentEvent === 'error') {
          callbacks.onError((payload as { detail: string }).detail);
        }
      }
    }
  }
}
