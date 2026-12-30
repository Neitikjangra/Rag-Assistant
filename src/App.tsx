import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronRight,
  FileText,
  Menu,
  MessageSquare,
  Paperclip,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteDocument,
  fetchBackends,
  fetchDocuments,
  fetchHealth,
  ingestFiles,
  queryDocuments,
  streamQuery,
} from './api';
import BenchmarksView from './components/BenchmarksView';
import type {
  BackendInfo,
  ChatMessage,
  Citation,
  DocumentMetadata,
  GroundednessResult,
  HealthResponse,
  SupportedBackendId,
} from './types';

function GroundednessBadge({ groundedness }: { groundedness: GroundednessResult }) {
  const [expanded, setExpanded] = useState(false);
  const dotColor =
    groundedness.label === 'grounded'
      ? '#15803d'
      : groundedness.label === 'partially_grounded'
        ? '#d97706'
        : '#dc2626';
  const labelText = groundedness.label.replace(/_/g, ' ');
  const pct = `${Math.round(groundedness.score * 100)}%`;

  return (
    <div className="mt-3 space-y-2">
      <div className="inline-flex items-center gap-2 rounded-full bg-[#e4f1ed] px-3 py-1 font-mono-dm text-[11px] uppercase tracking-wide text-[#126b68]">
        <span
          className="inline-block h-2 w-2 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
        <span>
          {labelText} · {pct}
        </span>
      </div>

      {groundedness.unsupported_sentences.length > 0 && (
        <div className="overflow-hidden rounded-[10px] border border-[#dfe5df] bg-[#fffdf8]">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex w-full items-center gap-2 bg-[#f3f1ec] px-3.5 py-2.5 text-left text-xs font-semibold text-[#17232b] transition hover:bg-[#eae7e0]"
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <AlertTriangle className="h-3.5 w-3.5 text-[#d97706]" />
            <span>Sentences not clearly supported by the source documents</span>
          </button>
          {expanded && (
            <ul className="list-disc space-y-1.5 py-3 pl-8 pr-4 text-sm text-[#17232b]">
              {groundedness.unsupported_sentences.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function CitationsExpander({ citations }: { citations: Citation[] }) {
  const [expanded, setExpanded] = useState(false);
  if (citations.length === 0) return null;

  return (
    <div className="mt-2.5 overflow-hidden rounded-[10px] border border-[#dfe5df] bg-[#fffdf8]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center gap-2 bg-[#f3f1ec] px-3.5 py-2.5 text-left text-xs font-semibold text-[#17232b] transition hover:bg-[#eae7e0]"
      >
        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <Paperclip className="h-3.5 w-3.5 text-[#126b68]" />
        <span>{citations.length} source citation(s)</span>
      </button>
      {expanded && (
        <div className="space-y-3 p-3.5">
          {citations.map((c, idx) => (
            <div key={c.chunk_id || idx} className="source-card">
              <strong className="block text-sm font-bold text-[#17232b]">
                [{idx + 1}] {c.filename}
                {c.page_number ? `, page ${c.page_number}` : ''}
              </strong>
              <small className="font-mono-dm mt-0.5 block text-[11px] text-[#64747a]">
                relevance {c.score.toFixed(3)}
              </small>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#17232b]">{c.snippet}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentMetadata[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestFeedback, setIngestFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [useStreaming, setUseStreaming] = useState(true);
  const [activeTab, setActiveTab] = useState<'chat' | 'benchmarks'>('chat');
  const [backends, setBackends] = useState<BackendInfo[]>([]);
  const [selectedBackend, setSelectedBackend] = useState<SupportedBackendId | ''>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [isQuerying, setIsQuerying] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const [healthData, docData, backendData] = await Promise.all([
        fetchHealth(),
        fetchDocuments(),
        fetchBackends(),
      ]);
      setHealth({
        ...healthData,
        documents_indexed: docData.documents.length,
        chunks_indexed: docData.total_chunks,
      });
      setHealthError(null);
      setDocuments(docData.documents);
      setBackends(backendData.backends);
      setSelectedDocIds((prev) =>
        prev.filter((id) => docData.documents.some((doc) => doc.doc_id === id)),
      );
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    setPendingFiles(selected);
    setIngestFeedback(null);
  };

  const handleIngest = async () => {
    if (pendingFiles.length === 0) return;
    setIsIngesting(true);
    setIngestFeedback(null);
    try {
      const result = await ingestFiles(pendingFiles);
      setIngestFeedback({
        type: 'success',
        text: `Indexed ${result.total_chunks_indexed} chunks from ${result.documents.length} new document(s).`,
      });
      setPendingFiles([]);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      await refreshState();
    } catch (err) {
      setIngestFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsIngesting(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      await deleteDocument(docId);
      await refreshState();
    } catch (err) {
      setIngestFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const toggleDocScope = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3 || isQuerying) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const assistantId = `assistant-${Date.now()}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setQuestion('');
    setIsQuerying(true);

    const activeDocIds = selectedDocIds.length > 0 ? selectedDocIds : null;
    const activeBackendOverride = selectedBackend || null;

    const updateAssistant = (updater: (msg: ChatMessage) => ChatMessage) => {
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? updater(m) : m)));
    };

    try {
      if (useStreaming) {
        await streamQuery(
          trimmed,
          activeDocIds,
          {
            onMeta: (meta) => {
              updateAssistant((m) => ({
                ...m,
                rewrittenQuestion: meta.rewritten_question,
                numContextChunks: meta.num_context_chunks,
                embeddingBackend: meta.embedding_backend,
                llmBackend: meta.llm_backend,
              }));
            },
            onToken: (text) => {
              updateAssistant((m) => ({
                ...m,
                content: m.content + text,
              }));
            },
            onDone: (done) => {
              updateAssistant((m) => ({
                ...m,
                content: done.answer,
                citations: done.citations,
                groundedness: done.groundedness,
                isStreaming: false,
              }));
            },
            onError: (detail) => {
              updateAssistant((m) => ({
                ...m,
                error: detail,
                isStreaming: false,
              }));
            },
          },
          activeBackendOverride,
        );
      } else {
        const result = await queryDocuments(trimmed, activeDocIds, activeBackendOverride);
        updateAssistant((m) => ({
          ...m,
          content: result.answer,
          rewrittenQuestion: result.rewritten_question,
          citations: result.citations,
          groundedness: result.groundedness,
          retrievalAttempts: result.retrieval_attempts,
          embeddingBackend: result.embedding_backend,
          llmBackend: result.llm_backend,
          latencyMs: result.latency_ms,
          isStreaming: false,
        }));
      }
    } catch (err) {
      updateAssistant((m) => ({
        ...m,
        error: err instanceof Error ? err.message : String(err),
        isStreaming: false,
      }));
    } finally {
      setIsQuerying(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col overflow-y-auto px-5 py-6 text-[#edf5ef]">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-[1.05rem] font-extrabold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[#e6a45d] text-base text-[#173b3b]">
            ✦
          </span>
          RAG Assistant
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1 text-[#b8cfca] hover:bg-white/10 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {healthError ? (
        <div className="rounded-lg border border-red-300/30 bg-red-900/30 p-3 text-xs text-red-100">
          Cannot reach backend: {healthError}
        </div>
      ) : health ? (
        <div className="space-y-3">
          <div className="font-mono-dm inline-flex items-center gap-1.5 rounded-full border border-[#dfe5df]/30 bg-[#fffdf8]/90 px-2.5 py-1 text-[11px] text-[#64747a]">
            <span className="font-medium text-[#126b68]">●</span> SYSTEM ONLINE
          </div>
          <div className="space-y-1 text-xs text-[#b8cfca]">
            <div>
              Embedding backend:{' '}
              <code className="font-mono-dm rounded bg-white/10 px-1.5 py-0.5 text-[#edf5ef]">
                {health.embedding_backend}
              </code>
            </div>
            <div>
              LLM backend:{' '}
              <code className="font-mono-dm rounded bg-white/10 px-1.5 py-0.5 text-[#edf5ef]">
                {health.llm_backend}
              </code>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div className="rounded-[10px] border border-white/12 bg-white/8 p-3">
              <div className="text-[11px] text-[#b8cfca]">Documents</div>
              <div className="mt-0.5 text-2xl font-bold text-white">{health.documents_indexed}</div>
            </div>
            <div className="rounded-[10px] border border-white/12 bg-white/8 p-3">
              <div className="text-[11px] text-[#b8cfca]">Chunks</div>
              <div className="mt-0.5 text-2xl font-bold text-white">{health.chunks_indexed}</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="text-xs text-[#b8cfca]">Connecting...</div>
      )}

      <hr className="my-5 border-[#edf5ef]/16" />

      <section className="space-y-3">
        <h2 className="text-sm font-bold text-[#edf5ef]">Ingest documents</h2>
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-[10px] border border-dashed border-white/30 bg-white/6 px-3 py-4 text-center transition hover:border-[#9ed8ca]">
          <Upload className="mb-1.5 h-5 w-5 text-[#9ed8ca]" />
          <span className="text-xs text-[#edf5ef]">Upload PDF, TXT, or Markdown files</span>
          <span className="mt-1 text-[11px] text-[#b8cfca]">
            {pendingFiles.length > 0
              ? `${pendingFiles.length} file(s) selected`
              : 'Click to browse'}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.markdown"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {pendingFiles.length > 0 && (
          <div className="space-y-2">
            <ul className="space-y-1 text-[11px] text-[#b8cfca]">
              {pendingFiles.map((f, idx) => (
                <li key={`${f.name}-${idx}`} className="truncate">
                  • {f.name}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => void handleIngest()}
              disabled={isIngesting}
              className="w-full rounded-lg border border-white/25 bg-[#e6a45d] px-3 py-2 text-xs font-bold text-[#173b3b] transition hover:brightness-105 disabled:opacity-60"
            >
              {isIngesting
                ? `Ingesting ${pendingFiles.length} file(s)...`
                : 'Ingest uploaded files'}
            </button>
          </div>
        )}

        {ingestFeedback && (
          <div
            className={`rounded-lg px-3 py-2 text-xs ${
              ingestFeedback.type === 'success'
                ? 'border border-[#9ed8ca]/40 bg-[#126b68]/40 text-[#edf5ef]'
                : 'border border-red-300/40 bg-red-900/40 text-red-100'
            }`}
          >
            {ingestFeedback.text}
          </div>
        )}
      </section>

      <hr className="my-5 border-[#edf5ef]/16" />

      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-[#edf5ef]">Indexed documents</h2>
        {documents.length === 0 ? (
          <p className="text-xs text-[#b8cfca]">No documents indexed yet.</p>
        ) : (
          <div className="space-y-2">
            {documents.map((doc) => (
              <div
                key={doc.doc_id}
                className="flex items-start justify-between gap-2 rounded-lg border border-white/10 bg-white/6 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#edf5ef]">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#9ed8ca]" />
                    <span className="truncate">{doc.filename}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#b8cfca]">
                    {doc.num_chunks} chunks{doc.num_pages ? ` · ${doc.num_pages} pg` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteDoc(doc.doc_id)}
                  title="Delete this document"
                  className="shrink-0 rounded-md border border-white/20 bg-white/8 p-1.5 text-[#edf5ef] transition hover:border-red-300 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <hr className="my-5 border-[#edf5ef]/16" />

      <section className="space-y-3">
        <h2 className="text-sm font-bold text-[#edf5ef]">Retrieval scope</h2>
        <p className="text-[11px] leading-relaxed text-[#b8cfca]">
          Restrict answers to specific documents (leave empty to search across the full corpus).
        </p>
        {documents.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {documents.map((doc) => {
              const active = selectedDocIds.includes(doc.doc_id);
              return (
                <button
                  key={doc.doc_id}
                  type="button"
                  onClick={() => toggleDocScope(doc.doc_id)}
                  className={`max-w-full truncate rounded-full border px-2.5 py-1 text-[11px] transition ${
                    active
                      ? 'border-[#9ed8ca] bg-[#9ed8ca]/20 font-semibold text-white'
                      : 'border-white/20 bg-white/5 text-[#b8cfca] hover:border-white/40'
                  }`}
                >
                  {doc.filename}
                </button>
              );
            })}
          </div>
        )}

        {backends.length > 0 && (
          <div className="pt-2">
            <label className="mb-1 block text-xs text-[#b8cfca]" htmlFor="llm-backend-select">
              Answer backend
            </label>
            <select
              id="llm-backend-select"
              value={selectedBackend}
              onChange={(e) => setSelectedBackend(e.target.value as SupportedBackendId | '')}
              className="w-full rounded-lg border border-white/20 bg-[#0f2929] px-2.5 py-1.5 text-xs text-[#edf5ef] focus:border-[#9ed8ca] focus:outline-none"
            >
              <option value="">Default ({health?.llm_backend || 'auto'})</option>
              {backends.map((b) => (
                <option key={b.id} value={b.id} disabled={!b.configured}>
                  {b.model}
                  {b.configured ? '' : ' (not configured)'}
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="flex cursor-pointer items-center justify-between pt-2 text-xs text-[#edf5ef]">
          <span>Stream responses</span>
          <button
            type="button"
            role="switch"
            aria-checked={useStreaming}
            onClick={() => setUseStreaming((prev) => !prev)}
            className={`relative h-5 w-9 rounded-full transition ${
              useStreaming ? 'bg-[#e6a45d]' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#173b3b] transition-transform ${
                useStreaming ? 'left-[18px]' : 'left-0.5'
              }`}
            />
          </button>
        </label>
      </section>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="hidden w-[300px] shrink-0 bg-[#173b3b] lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[300px] max-w-[85vw] bg-[#173b3b] shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/40"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main area */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-[#dfe5df] bg-[#f7f5ef]/85 px-4 py-3 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#dfe5df] bg-[#fffdf8] px-3 py-1.5 text-sm font-semibold text-[#17232b]"
          >
            <Menu className="h-4 w-4" />
            <span>Documents</span>
          </button>
          <span className="text-sm font-extrabold tracking-tight text-[#17232b]">
            ✦ RAG Assistant
          </span>
        </div>

        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-5 pb-32 pt-6 sm:px-8">
          <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-[#dfe5df] pb-3">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'chat'
                  ? 'bg-[#173b3b] text-[#edf5ef]'
                  : 'border border-[#dfe5df] bg-[#fffdf8] text-[#17232b] hover:bg-[#f3f1ec]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Workspace Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('benchmarks')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                activeTab === 'benchmarks'
                  ? 'bg-[#173b3b] text-[#edf5ef]'
                  : 'border border-[#dfe5df] bg-[#fffdf8] text-[#17232b] hover:bg-[#f3f1ec]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Benchmarks &amp; Tests
            </button>
          </div>

          {activeTab === 'benchmarks' ? (
            <BenchmarksView />
          ) : (
            <>
              <section className="max-w-[760px] pb-7 pt-2">
                <div className="font-mono-dm mb-3 text-[11px] font-medium uppercase tracking-[0.08em] text-[#126b68]">
                  Private knowledge workspace
                </div>
                <h1 className="text-[clamp(2.3rem,5vw,4rem)] font-extrabold leading-[1.03] tracking-[-0.03em] text-[#17232b]">
                  Find the signal
                  <br />
                  in your documents.
                </h1>
                <p className="mt-4 max-w-[590px] text-[1.02rem] leading-relaxed text-[#64747a]">
                  Ask naturally. Get answers anchored to the files you trust, with the evidence
                  visible when it matters.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {[
                    ['01', 'INGEST'],
                    ['02', 'RETRIEVE'],
                    ['03', 'VERIFY'],
                  ].map(([num, label]) => (
                    <span
                      key={num}
                      className="font-mono-dm inline-flex items-center gap-1.5 rounded-full border border-[#dfe5df] bg-[#fffdf8]/80 px-3 py-1.5 text-[11px] text-[#64747a]"
                    >
                      <b className="font-medium text-[#126b68]">{num}</b> {label}
                    </span>
                  ))}
                </div>
              </section>

              {documents.length === 0 && (
                <div className="mb-6 rounded-[12px] border border-[#126b68]/20 bg-[#e4f1ed]/70 px-4 py-3 text-sm text-[#173b3b]">
                  Upload at least one document in the sidebar to get started.
                </div>
              )}

              <div className="space-y-4">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-[14px] border border-[#dfe5df] px-5 py-4 shadow-[0_8px_25px_rgba(29,53,51,0.035)] ${
                      msg.role === 'user' ? 'bg-[#f1efe8]/90' : 'bg-[#fffdf8]/90'
                    }`}
                  >
                    <div className="mb-1.5 font-mono-dm text-[10px] font-medium uppercase tracking-wider text-[#64747a]">
                      {msg.role === 'user' ? 'You' : 'RAG Assistant'}
                    </div>

                    {msg.error ? (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                        Error: {msg.error}
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[#17232b]">
                        {msg.content || (msg.isStreaming ? 'Thinking...' : '')}
                        {msg.isStreaming && msg.content && <span className="animate-pulse">▌</span>}
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.rewrittenQuestion && (
                      <div className="mt-2.5 text-xs text-[#64747a]">
                        Rewritten query: <em>{msg.rewrittenQuestion}</em>
                        {msg.numContextChunks !== undefined && (
                          <> · {msg.numContextChunks} context chunk(s)</>
                        )}
                        {msg.retrievalAttempts !== undefined && (
                          <> · {msg.retrievalAttempts} retrieval attempt(s)</>
                        )}
                        {msg.latencyMs !== undefined && <> · {msg.latencyMs.toFixed(0)} ms</>}
                        {msg.embeddingBackend && msg.llmBackend && (
                          <>
                            {' '}
                            ·{' '}
                            <code className="font-mono-dm rounded bg-[#6f7073] px-1.5 py-0.5 text-[11px] text-[#9ed8ca]">
                              {msg.embeddingBackend}
                            </code>{' '}
                            +{' '}
                            <code className="font-mono-dm rounded bg-[#6f7073] px-1.5 py-0.5 text-[11px] text-[#9ed8ca]">
                              {msg.llmBackend}
                            </code>
                          </>
                        )}
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.groundedness && (
                      <GroundednessBadge groundedness={msg.groundedness} />
                    )}

                    {msg.role === 'assistant' && msg.citations && (
                      <CitationsExpander citations={msg.citations} />
                    )}
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
            </>
          )}
        </div>

        {/* Sticky chat input */}
        {activeTab === 'chat' && (
          <div className="sticky bottom-0 border-t border-[#dfe5df]/70 bg-[#f7f5ef]/90 px-5 py-4 backdrop-blur sm:px-8">
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mx-auto flex w-full max-w-4xl items-center gap-2 rounded-[14px] border border-[#dfe5df] bg-[#17232b] px-4 py-2.5 shadow-[0_18px_50px_rgba(29,53,51,0.12)]"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about your ingested documents..."
                className="flex-1 bg-transparent text-sm text-white placeholder-[#94a3a8] focus:outline-none"
                disabled={isQuerying}
              />
              <button
                type="submit"
                disabled={isQuerying || question.trim().length < 3}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e6a45d] text-[#173b3b] transition hover:brightness-105 disabled:opacity-40"
                aria-label="Send question"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
