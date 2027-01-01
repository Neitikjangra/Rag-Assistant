import { useCallback, useEffect, useState } from 'react';
import {
  clearAllDocuments,
  deleteDocument,
  fetchDocuments,
  ingestFiles,
  queryDocuments,
  streamQuery,
} from './api';
import BenchmarksView from './components/BenchmarksView';
import CommandPalette from './components/CommandPalette';
import ReferenceLanding from './components/ReferenceLanding';
import TopNav, { type AppView } from './components/TopNav';
import WorkspaceView from './components/WorkspaceView';
import type { ChatMessage, DocumentMetadata } from './types';

function makeId(): string {
  return Math.random().toString(36).slice(2, 11);
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [documents, setDocuments] = useState<DocumentMetadata[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamEnabled, setStreamEnabled] = useState(true);
  const [isQuerying, setIsQuerying] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [uploadTriggerCounter, setUploadTriggerCounter] = useState(0);

  const syncDocuments = useCallback(async () => {
    try {
      const list = await fetchDocuments();
      setDocuments(list.documents);
      setTotalChunks(list.total_chunks);
      setSelectedDocIds((prev) =>
        prev.filter((id) => list.documents.some((d) => d.doc_id === id)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach the document service.');
    }
  }, []);

  useEffect(() => {
    void syncDocuments();
  }, [syncDocuments]);

  // Global Cmd+K / "/" keyboard shortcut opening Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (e.key === '/' && !isTyping) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleNavigate = useCallback(
    (view: AppView, sectionId?: string) => {
      if (view === 'workspace' && activeView === 'workspace') {
        setUploadTriggerCounter((c) => c + 1);
        return;
      }
      setActiveView(view);
      if (sectionId) {
        requestAnimationFrame(() => {
          setTimeout(() => {
            document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
          }, 50);
        });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [activeView],
  );

  const handleTriggerUpload = useCallback(() => {
    setActiveView('workspace');
    setTimeout(() => setUploadTriggerCounter((c) => c + 1), 60);
  }, []);

  const handleAskFromAnywhere = useCallback((question: string) => {
    setPendingQuestion(question);
    setActiveView('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleUploadFiles = useCallback(async (files: File[]) => {
    setIsUploading(true);
    setUploadNotice(null);
    setError(null);
    try {
      const result = await ingestFiles(files);
      if (result.documents.length > 0) {
        setDocuments((prev) => {
          const map = new Map<string, DocumentMetadata>();
          for (const d of prev) map.set(d.doc_id, d);
          for (const d of result.documents) map.set(d.doc_id, d);
          const merged = Array.from(map.values());
          setTotalChunks(merged.reduce((sum, d) => sum + d.num_chunks, 0));
          return merged;
        });
      }

      const parts: string[] = [];
      if (result.documents.length > 0) {
        parts.push(
          `Indexed ${result.documents.length} ${result.documents.length === 1 ? 'document' : 'documents'} (${result.total_chunks_indexed} chunks).`,
        );
      }
      if (result.skipped_duplicates && result.skipped_duplicates.length > 0) {
        parts.push(`Already indexed: ${result.skipped_duplicates.join(', ')}.`);
      }
      if (result.failed_files && result.failed_files.length > 0) {
        parts.push(
          `Skipped: ${result.failed_files.map((f) => `${f.filename} (${f.error})`).join('; ')}.`,
        );
      }

      setUploadNotice({
        type:
          result.documents.length > 0
            ? 'success'
            : result.failed_files && result.failed_files.length > 0
              ? 'error'
              : 'info',
        message: parts.join(' ') || 'No new documents were added.',
      });
      return result;
    } catch (err) {
      setUploadNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to upload documents.',
      });
    } finally {
      setIsUploading(false);
    }
  }, []);

  const handleDeleteDocument = useCallback(async (docId: string) => {
    setError(null);
    try {
      await deleteDocument(docId);
      setDocuments((prev) => {
        const next = prev.filter((d) => d.doc_id !== docId);
        setTotalChunks(next.reduce((sum, d) => sum + d.num_chunks, 0));
        return next;
      });
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete document.');
    }
  }, []);

  const handleClearAllDocuments = useCallback(async () => {
    setError(null);
    setUploadNotice(null);
    try {
      await clearAllDocuments();
      setDocuments([]);
      setTotalChunks(0);
      setSelectedDocIds([]);
      setMessages([]);
      setUploadNotice({
        type: 'info',
        message: 'All indexed documents were cleared.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear documents.');
    }
  }, []);

  const handleToggleDocScope = useCallback((docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  }, []);

  const handleAsk = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (trimmed.length < 3 || documents.length === 0) return;

      setError(null);
      setIsQuerying(true);

      const userMsgId = makeId();
      const assistantMsgId = makeId();
      const scope = selectedDocIds.length > 0 ? selectedDocIds : null;

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: trimmed },
        {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          isStreaming: streamEnabled,
        },
      ]);

      try {
        if (streamEnabled) {
          let streamedText = '';
          let settled = false;
          const startedAt = performance.now();
          await streamQuery(trimmed, scope, {
            onMeta: (meta) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        rewrittenQuestion: meta.rewritten_question,
                        numContextChunks: meta.num_context_chunks,
                        citations: meta.citations ?? m.citations,
                        retrievalLatencyUs: meta.retrieval_latency_us ?? m.retrievalLatencyUs,
                      }
                    : m,
                ),
              );
            },
            onToken: (text) => {
              streamedText += text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: streamedText } : m,
                ),
              );
            },
            onDone: (done) => {
              settled = true;
              const latencyMs =
                typeof done.latency_ms === 'number'
                  ? done.latency_ms
                  : Math.round(performance.now() - startedAt);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: done.answer || streamedText,
                        citations: done.citations,
                        groundedness: done.groundedness,
                        latencyMs,
                        retrievalLatencyUs: done.retrieval_latency_us ?? m.retrievalLatencyUs,
                        isStreaming: false,
                      }
                    : m,
                ),
              );
            },
            onError: (detail) => {
              settled = true;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, error: detail, isStreaming: false }
                    : m,
                ),
              );
            },
          });

          if (!settled) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: m.content || streamedText,
                      isStreaming: false,
                    }
                  : m,
              ),
            );
          }
        } else {
          const resp = await queryDocuments(trimmed, scope);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: resp.answer,
                    rewrittenQuestion: resp.rewritten_question,
                    citations: resp.citations,
                    groundedness: resp.groundedness,
                    retrievalAttempts: resp.retrieval_attempts,
                    latencyMs: resp.latency_ms,
                    retrievalLatencyUs: resp.retrieval_latency_us,
                    isStreaming: false,
                  }
                : m,
            ),
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to generate an answer.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId ? { ...m, error: message, isStreaming: false } : m,
          ),
        );
      } finally {
        setIsQuerying(false);
      }
    },
    [documents.length, selectedDocIds, streamEnabled],
  );

  return (
    <div className="relative min-h-screen bg-[#0f1f16] text-[#f4f6e8]">
      <TopNav
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenPalette={() => setPaletteOpen(true)}
        docCount={documents.length}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        documents={documents}
        onNavigate={handleNavigate}
        onAskQuestion={handleAskFromAnywhere}
        onTriggerUpload={handleTriggerUpload}
      />

      {activeView === 'overview' && (
        <main className="animate-view-fade">
          <ReferenceLanding
            onOpenWorkspace={() => handleNavigate('workspace')}
            onOpenBenchmarks={() => handleNavigate('benchmarks')}
            onOpenPalette={() => setPaletteOpen(true)}
            onSubmitSearch={handleAskFromAnywhere}
            onNavigateSection={(sectionId) => handleNavigate('overview', sectionId)}
          />
        </main>
      )}

      {activeView === 'workspace' && (
        <main className="animate-view-fade">
          <WorkspaceView
            documents={documents}
            totalChunks={totalChunks}
            selectedDocIds={selectedDocIds}
            onToggleDocScope={handleToggleDocScope}
            onClearScope={() => setSelectedDocIds([])}
            messages={messages}
            streamEnabled={streamEnabled}
            onToggleStream={() => setStreamEnabled((s) => !s)}
            isQuerying={isQuerying}
            isUploading={isUploading}
            uploadNotice={uploadNotice}
            onDismissNotice={() => setUploadNotice(null)}
            onUploadFiles={handleUploadFiles}
            onDeleteDocument={handleDeleteDocument}
            onClearAllDocuments={handleClearAllDocuments}
            onAsk={handleAsk}
            onClearChat={() => setMessages([])}
            error={error}
            onDismissError={() => setError(null)}
            pendingQuestion={pendingQuestion}
            onConsumePendingQuestion={() => setPendingQuestion(null)}
            uploadTriggerCounter={uploadTriggerCounter}
          />
        </main>
      )}

      {activeView === 'benchmarks' && (
        <main className="animate-view-fade">
          <BenchmarksView />
        </main>
      )}
    </div>
  );
}
