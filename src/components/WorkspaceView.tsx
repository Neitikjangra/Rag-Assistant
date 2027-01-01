import {
  type DragEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  ArrowUp,
  CheckCircle2,
  FileText,
  FolderOpen,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ChatMessage, Citation, DocumentMetadata, IngestResponse } from '../types';

interface WorkspaceViewProps {
  documents: DocumentMetadata[];
  totalChunks: number;
  selectedDocIds: string[];
  onToggleDocScope: (docId: string) => void;
  onClearScope: () => void;
  messages: ChatMessage[];
  streamEnabled: boolean;
  onToggleStream: () => void;
  isQuerying: boolean;
  isUploading: boolean;
  uploadNotice: { type: 'success' | 'info' | 'error'; message: string } | null;
  onDismissNotice: () => void;
  onUploadFiles: (files: File[]) => Promise<IngestResponse | void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onClearAllDocuments: () => Promise<void>;
  onAsk: (question: string) => Promise<void>;
  onClearChat: () => void;
  error: string | null;
  onDismissError: () => void;
  pendingQuestion: string | null;
  onConsumePendingQuestion: () => void;
  uploadTriggerCounter: number;
}

function formatGroundedLabel(label: string): string {
  if (label === 'grounded') return 'Grounded';
  if (label === 'partially_grounded') return 'Partially grounded';
  return 'Low support';
}

function groundedTextClass(label: string): string {
  if (label === 'grounded') return 'text-[#2f6338]';
  if (label === 'partially_grounded') return 'text-[#a8551f]';
  return 'text-[#9e3f33]';
}

function groundedBarClass(label: string): string {
  if (label === 'grounded') return 'bg-[#4f7f48]';
  if (label === 'partially_grounded') return 'bg-[#d97634]';
  return 'bg-[#b84a3c]';
}

function groundedBadgeClass(label: string): string {
  if (label === 'grounded') return 'bg-[#dce8ca] text-[#224729] border-[#8da95b]/40';
  if (label === 'partially_grounded') return 'bg-[#f6e2cf] text-[#8f4416] border-[#d97634]/35';
  return 'bg-[#f5dbd7] text-[#8c3227] border-[#b84a3c]/35';
}

export default function WorkspaceView({
  documents,
  totalChunks,
  selectedDocIds,
  onToggleDocScope,
  onClearScope,
  messages,
  streamEnabled,
  onToggleStream,
  isQuerying,
  isUploading,
  uploadNotice,
  onDismissNotice,
  onUploadFiles,
  onDeleteDocument,
  onClearAllDocuments,
  onAsk,
  onClearChat,
  error,
  onDismissError,
  pendingQuestion,
  onConsumePendingQuestion,
  uploadTriggerCounter,
}: WorkspaceViewProps) {
  const [question, setQuestion] = useState('');
  const [docFilter, setDocFilter] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [mobileEvidenceOpen, setMobileEvidenceOpen] = useState(false);
  const [focusedMessageId, setFocusedMessageId] = useState<string | null>(null);
  const [focusedCitationIdx, setFocusedCitationIdx] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const prevTriggerRef = useRef(uploadTriggerCounter);

  useEffect(() => {
    if (!archiveOpen && !mobileEvidenceOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setArchiveOpen(false);
        setMobileEvidenceOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [archiveOpen, mobileEvidenceOpen]);

  useEffect(() => {
    if (uploadTriggerCounter !== prevTriggerRef.current) {
      prevTriggerRef.current = uploadTriggerCounter;
      fileInputRef.current?.click();
    }
  }, [uploadTriggerCounter]);

  useEffect(() => {
    if (!pendingQuestion) return;
    if (documents.length > 0 && !isQuerying) {
      const q = pendingQuestion;
      onConsumePendingQuestion();
      void onAsk(q);
    } else {
      setQuestion(pendingQuestion);
      onConsumePendingQuestion();
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [pendingQuestion, documents.length, isQuerying, onAsk, onConsumePendingQuestion]);

  useEffect(() => {
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && !m.error && (m.citations?.length || m.groundedness));
    if (latestAssistant && latestAssistant.id !== focusedMessageId) {
      setFocusedMessageId(latestAssistant.id);
      setFocusedCitationIdx(null);
    }
  }, [messages, focusedMessageId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const filteredDocuments = useMemo(() => {
    const needle = docFilter.trim().toLowerCase();
    if (!needle) return documents;
    return documents.filter(
      (d) =>
        d.filename.toLowerCase().includes(needle) ||
        d.doc_type.toLowerCase().includes(needle),
    );
  }, [documents, docFilter]);

  const maxDocChunks = useMemo(
    () => Math.max(1, ...documents.map((d) => d.num_chunks)),
    [documents],
  );

  const inspectedMessage = useMemo(() => {
    if (focusedMessageId) {
      const match = messages.find((m) => m.id === focusedMessageId && m.role === 'assistant');
      if (match) return match;
    }
    return [...messages].reverse().find((m) => m.role === 'assistant' && !m.error) || null;
  }, [messages, focusedMessageId]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (fileInputRef.current) fileInputRef.current.value = '';
    await onUploadFiles(files);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading) return;
    void handleFilesSelected(e.dataTransfer.files);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3 || isQuerying || documents.length === 0) return;
    setQuestion('');
    await onAsk(trimmed);
  };

  const handleRemoveDoc = async (docId: string) => {
    setDeletingDocId(docId);
    try {
      await onDeleteDocument(docId);
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleInspectCitation = (msgId: string, idx: number) => {
    setFocusedMessageId(msgId);
    setFocusedCitationIdx(idx);
    if (window.matchMedia('(min-width: 1280px)').matches) {
      setInspectorOpen(true);
    } else {
      setArchiveOpen(false);
      setMobileEvidenceOpen(true);
    }
  };

  const handleToggleEvidence = () => {
    if (window.matchMedia('(min-width: 1280px)').matches) {
      setInspectorOpen((o) => !o);
    } else {
      setArchiveOpen(false);
      setMobileEvidenceOpen((o) => !o);
    }
  };

  return (
    <div
      className="flex min-h-[100dvh] w-full flex-col bg-[#f4f6df] pt-[max(74px,calc(66px+env(safe-area-inset-top)))] text-[#13241a] md:h-[100dvh] md:flex-row md:overflow-hidden"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Full-viewport drag highlight overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-[80] flex items-center justify-center bg-[#0f1f16]/70 p-4 backdrop-blur-md">
          <div className="w-full max-w-[420px] rounded-[28px] border border-[#c8db7a]/60 bg-[#14281c]/95 px-6 py-8 text-center text-[#f4f6e8] shadow-2xl sm:px-10 sm:py-10">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#c8db7a]/20 text-[#c8db7a]">
              <Upload className="h-5 w-5" />
            </div>
            <p className="font-serif-ed mt-4 text-[24px] font-normal sm:text-[30px]">
              Drop files to index immediately
            </p>
            <p className="font-mono-tab mt-1.5 text-[11px] uppercase tracking-[0.14em] text-[#c8db7a]/85">
              PDF · TXT · Markdown · Up to 15 MB
            </p>
          </div>
        </div>
      )}

      {/* Mobile backdrop for Archive drawer */}
      {archiveOpen && (
        <div
          className="fixed inset-0 z-[65] bg-[#0a1610]/55 backdrop-blur-xs md:hidden"
          onClick={() => setArchiveOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Tablet/Mobile backdrop for Evidence drawer */}
      {mobileEvidenceOpen && (
        <div
          className="fixed inset-0 z-[65] bg-[#0a1610]/45 backdrop-blur-xs xl:hidden"
          onClick={() => setMobileEvidenceOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* PANE 1: Left Deep Botanical Forest Archive Rail (slide-over drawer on < md) */}
      <aside
        className={`fixed inset-y-0 left-0 z-[70] flex w-[min(320px,88vw)] shrink-0 flex-col bg-[#0f1f16] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-[#f4f6e8] shadow-2xl transition-transform duration-300 ease-out md:static md:z-auto md:m-3 md:mr-0 md:w-[272px] md:translate-x-0 md:rounded-[26px] md:pt-0 md:pb-0 md:shadow-[0_24px_60px_-28px_rgba(15,31,22,0.55)] lg:w-[308px] ${
          archiveOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Document archive"
      >
        {/* Archive Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.09] px-5 py-4.5">
          <div>
            <h2 className="font-serif-ed text-[21px] font-normal tracking-[-0.01em] text-[#f4f6e8]">
              Archive
            </h2>
            <p className="font-mono-tab mt-0.5 text-[11px] text-[#c8db7a]/75">
              {documents.length} {documents.length === 1 ? 'file' : 'files'} · {totalChunks}{' '}
              {totalChunks === 1 ? 'chunk' : 'chunks'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
          {documents.length > 0 && (
            <div className="text-[11px]">
              {!confirmClearAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#f4f6e8]/65 transition hover:bg-white/[0.08] hover:text-[#f5b4a7]"
                >
                  Clear all
                </button>
              ) : (
                <span className="flex items-center gap-1.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearAll(false);
                      void onClearAllDocuments();
                    }}
                    className="rounded-full bg-[#b84a3c]/25 px-2.5 py-0.5 text-[#ffd3cb] hover:bg-[#b84a3c]/40"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rounded-full px-2 py-0.5 text-[#f4f6e8]/70 hover:text-white"
                  >
                    No
                  </button>
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => setArchiveOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#f4f6e8]/70 transition hover:bg-white/[0.1] hover:text-white md:hidden"
            aria-label="Close archive"
          >
            <X className="h-4 w-4" />
          </button>
          </div>
        </div>

        {/* Auto-Ingest Drop Zone */}
        <div className="border-b border-white/[0.08] p-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.markdown"
            multiple
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />
          <button
            type="button"
            onClick={() => !isUploading && fileInputRef.current?.click()}
            disabled={isUploading}
            className="group flex w-full flex-col items-center justify-center rounded-[20px] border border-dashed border-[#c8db7a]/35 bg-white/[0.04] px-4 py-5 text-center transition hover:border-[#c8db7a]/75 hover:bg-[#c8db7a]/[0.09] disabled:opacity-70"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin text-[#c8db7a]" />
                <span className="mt-2.5 text-[13px] font-medium text-[#f4f6e8]">
                  Indexing files...
                </span>
                <span className="font-mono-tab mt-0.5 text-[10.5px] text-[#c8db7a]/75">
                  Extracting &amp; vectorizing
                </span>
              </>
            ) : (
              <>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#c8db7a]/18 text-[#c8db7a] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:bg-[#c8db7a]/28">
                  <Upload className="h-4 w-4" />
                </span>
                <span className="mt-2.5 text-[13px] font-medium text-[#f4f6e8]">
                  Upload documents
                </span>
                <span className="font-mono-tab mt-0.5 text-[10px] uppercase tracking-[0.1em] text-[#f4f6e8]/55">
                  PDF · TXT · MD · Max 15 MB
                </span>
              </>
            )}
          </button>

          {uploadNotice && (
            <div
              className={`mt-3 flex items-start justify-between gap-2 rounded-[16px] border px-3.5 py-2.5 text-[12px] leading-[1.45] ${
                uploadNotice.type === 'success'
                  ? 'border-[#c8db7a]/35 bg-[#c8db7a]/[0.12] text-[#e7f2be]'
                  : uploadNotice.type === 'error'
                    ? 'border-[#e08374]/40 bg-[#b84a3c]/[0.2] text-[#ffd4cc]'
                    : 'border-[#e89a54]/35 bg-[#d97634]/[0.16] text-[#fae0c8]'
              }`}
            >
              <span className="flex items-start gap-2">
                {uploadNotice.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <span>{uploadNotice.message}</span>
              </span>
              <button
                type="button"
                onClick={onDismissNotice}
                className="shrink-0 opacity-70 hover:opacity-100"
                aria-label="Dismiss upload notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Live Archive Filter */}
        {documents.length > 0 && (
          <div className="px-4 pt-3 pb-2">
            <div className="flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.05] px-3.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#c8db7a]/70" />
              <input
                type="text"
                value={docFilter}
                onChange={(e) => setDocFilter(e.target.value)}
                placeholder="Filter archive..."
                className="w-full bg-transparent text-[12.5px] text-[#f4f6e8] placeholder:text-[#f4f6e8]/45 focus:outline-none"
                aria-label="Filter indexed documents"
              />
              {docFilter && (
                <button
                  type="button"
                  onClick={() => setDocFilter('')}
                  className="text-[#f4f6e8]/55 hover:text-white"
                  aria-label="Clear filter"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Indexed Document Ledger */}
        <div className="scroll-touch flex-1 overflow-y-auto px-3 py-2">
          {selectedDocIds.length > 0 && (
            <div className="mb-2 flex items-center justify-between rounded-full border border-[#e89a54]/35 bg-[#d97634]/20 px-3.5 py-1.5 text-[11px] text-[#fae0c8]">
              <span className="font-mono-tab uppercase tracking-[0.06em]">
                Scoped: {selectedDocIds.length}
              </span>
              <button
                type="button"
                onClick={onClearScope}
                className="font-medium underline hover:text-white"
              >
                Reset
              </button>
            </div>
          )}

          {documents.length === 0 ? (
            <div className="rounded-[18px] bg-white/[0.03] px-4 py-6 text-[12.5px] leading-[1.6] text-[#f4f6e8]/60">
              No files indexed yet. Drop any PDF, text, or Markdown file above to populate your
              private archive.
            </div>
          ) : filteredDocuments.length === 0 ? (
            <div className="px-3 py-6 text-[12.5px] text-[#f4f6e8]/55">
              No documents match &ldquo;{docFilter}&rdquo;.
            </div>
          ) : (
            <ul className="space-y-1.5">
              {filteredDocuments.map((doc) => {
                const scoped = selectedDocIds.includes(doc.doc_id);
                const removing = deletingDocId === doc.doc_id;
                const chunkRatio = Math.max(10, (doc.num_chunks / maxDocChunks) * 100);
                return (
                  <li
                    key={doc.doc_id}
                    className={`group rounded-[16px] border transition ${
                      scoped
                        ? 'border-[#e89a54]/45 bg-[#d97634]/[0.16]'
                        : 'border-white/[0.06] bg-white/[0.03] hover:border-[#c8db7a]/30 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 px-3.5 py-3">
                      <button
                        type="button"
                        onClick={() => onToggleDocScope(doc.doc_id)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                        title={
                          scoped
                            ? 'Remove from search scope'
                            : 'Filter answers to this document'
                        }
                      >
                        <FileText
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            scoped ? 'text-[#e89a54]' : 'text-[#c8db7a]/80'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-[#f4f6e8]">
                            {doc.filename}
                          </div>
                          <div className="font-mono-tab mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#f4f6e8]/55">
                            <span>{doc.doc_type.toUpperCase()}</span>
                            {doc.num_pages ? <span>· {doc.num_pages}p</span> : null}
                            <span>· {doc.num_chunks} ch</span>
                          </div>
                          {/* Proportional sage/amber chunk bar */}
                          <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                scoped ? 'bg-[#e89a54]' : 'bg-[#c8db7a]/80'
                              }`}
                              style={{ width: `${chunkRatio}%` }}
                            />
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleRemoveDoc(doc.doc_id)}
                        disabled={removing}
                        className="mt-0.5 shrink-0 rounded-full p-1 text-[#f4f6e8]/45 transition hover:bg-white/[0.08] hover:text-[#f5b4a7] disabled:opacity-50"
                        aria-label={`Delete ${doc.filename}`}
                      >
                        {removing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer Controls */}
        <div className="space-y-3 border-t border-white/[0.08] p-4">
          <div className="flex items-center justify-between text-[12.5px] text-[#f4f6e8]/85">
            <span>Stream responses</span>
            <button
              type="button"
              role="switch"
              aria-checked={streamEnabled}
              onClick={onToggleStream}
              className={`relative h-5.5 w-10 rounded-full transition ${
                streamEnabled ? 'bg-[#c8db7a]' : 'bg-white/[0.16]'
              }`}
              aria-label="Toggle response streaming"
            >
              <span
                className={`absolute top-0.5 left-0.5 h-4.5 w-4.5 rounded-full transition-transform ${
                  streamEnabled ? 'translate-x-[18px] bg-[#13241a]' : 'translate-x-0 bg-[#f4f6df]'
                }`}
              />
            </button>
          </div>
          <div className="flex items-start gap-2 text-[11px] leading-[1.45] text-[#f4f6e8]/55">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c8db7a]" />
            <span>In-memory parsing. Raw files are never saved to disk.</span>
          </div>
        </div>
      </aside>

      {/* PANE 2: Center Warm Cream Inquiry Reading Studio */}
      <section className="flex min-h-0 flex-1 flex-col bg-[#f4f6df]">
        {/* Stage Header Bar */}
        <div className="flex min-h-[58px] shrink-0 items-center justify-between gap-2 border-b border-[#13241a]/10 px-3.5 py-2 sm:px-6 md:h-[60px] md:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setMobileEvidenceOpen(false);
                setArchiveOpen(true);
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#13241a]/14 bg-[#fafbef] px-3 text-[12px] font-medium text-[#13241a] transition hover:bg-[#e6ecd0] md:hidden"
              aria-label="Open document archive"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#3b6e44]" />
              <span>Archive</span>
              {documents.length > 0 && (
                <span className="font-mono-tab rounded-full bg-[#dce8ca] px-1.5 py-0.5 text-[10px] font-semibold text-[#1e4226]">
                  {documents.length}
                </span>
              )}
            </button>
            <span className="font-serif-ed hidden text-[20px] font-normal text-[#13241a] md:inline">
              Inquiry
            </span>
            <span className="hidden h-3.5 w-px bg-[#13241a]/15 md:inline" />
            <span className="hidden truncate font-mono-tab text-[11.5px] text-[#526255] sm:inline">
              {selectedDocIds.length > 0
                ? `${selectedDocIds.length} scoped ${selectedDocIds.length === 1 ? 'file' : 'files'}`
                : documents.length > 0
                  ? `All ${documents.length} indexed ${documents.length === 1 ? 'file' : 'files'}`
                  : 'Awaiting documents'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearChat();
                  setFocusedMessageId(null);
                  setFocusedCitationIdx(null);
                }}
                className="h-9 rounded-full border border-[#13241a]/15 px-3 text-[12px] font-medium text-[#3c4f41] transition hover:border-[#13241a]/35 hover:bg-[#e8eed2] hover:text-[#13241a] sm:px-3.5"
              >
                <span className="hidden sm:inline">New thread</span>
                <span className="sm:hidden">Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleEvidence}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#13241a]/14 bg-[#fafbef] px-3 text-[12px] font-medium text-[#13241a] transition hover:bg-[#e6ecd0] sm:px-3.5"
              aria-label="Toggle evidence inspector"
            >
              {inspectorOpen ? (
                <PanelRightClose className="hidden h-3.5 w-3.5 xl:block" />
              ) : (
                <PanelRightOpen className="hidden h-3.5 w-3.5 xl:block" />
              )}
              <PanelRightOpen className="h-3.5 w-3.5 xl:hidden" />
              <span>Evidence</span>
              {inspectedMessage?.citations?.length ? (
                <span className="font-mono-tab rounded-full bg-[#e6edd1] px-1.5 py-0.5 text-[10px] font-semibold text-[#224729] xl:hidden">
                  {inspectedMessage.citations.length}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* Reading Stream */}
        <div className="scroll-touch flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
          {uploadNotice && !archiveOpen && (
            <div
              className={`mx-auto mb-5 flex max-w-[760px] items-start justify-between gap-2.5 rounded-[18px] border px-4 py-3 text-[12.5px] leading-[1.45] md:hidden ${
                uploadNotice.type === 'success'
                  ? 'border-[#8da95b]/45 bg-[#e6edd1] text-[#224729]'
                  : uploadNotice.type === 'error'
                    ? 'border-[#b84a3c]/35 bg-[#f6deda] text-[#7a2c22]'
                    : 'border-[#d97634]/35 bg-[#f6e2cf] text-[#833d12]'
              }`}
            >
              <span className="flex items-start gap-2">
                {uploadNotice.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{uploadNotice.message}</span>
              </span>
              <button
                type="button"
                onClick={onDismissNotice}
                className="shrink-0 opacity-75 hover:opacity-100"
                aria-label="Dismiss upload notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {error && (
            <div className="mx-auto mb-6 flex max-w-[760px] items-start justify-between gap-3 rounded-[20px] border border-[#b84a3c]/30 bg-[#f6deda] px-4.5 py-3.5 text-[13.5px] text-[#7a2c22]">
              <span className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </span>
              <button
                type="button"
                onClick={onDismissError}
                className="shrink-0 opacity-75 hover:opacity-100"
                aria-label="Dismiss error"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-[600px] flex-col items-start justify-center py-8">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#8da95b]/35 bg-[#e6edd1] px-3.5 py-1 text-[11.5px] font-medium text-[#2c4a32]">
                <Sparkles className="h-3.5 w-3.5 text-[#5b7d3c]" />
                <span>Grounded Studio</span>
              </div>
              <h1 className="font-serif-ed text-balance mt-5 text-[clamp(2.4rem,4.4vw,3.6rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[#13241a]">
                {documents.length === 0 ? (
                  <>
                    Add your first file to begin{' '}
                    <span className="italic text-[#5e7c3d]">grounded</span> inquiry.
                  </>
                ) : (
                  <>
                    Ask precisely. Verify every{' '}
                    <span className="italic text-[#c26328]">citation</span> beside it.
                  </>
                )}
              </h1>
              <p className="mt-4 text-[15px] leading-[1.7] text-[#526255]">
                {documents.length === 0
                  ? 'Drag and drop PDF, TXT, or Markdown files anywhere on this screen. Indexing starts immediately in memory.'
                  : 'Answers stream with inline source markers. Click any citation pill to inspect the exact passage inside the Evidence drawer.'}
              </p>

              {documents.length === 0 ? (
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2.5 rounded-full bg-[#13241a] px-6 py-3 text-[13px] font-semibold text-[#f4f6df] shadow-[0_14px_30px_-14px_rgba(19,36,26,0.55)] transition hover:bg-[#23402c]"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Select Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveOpen(true)}
                    className="inline-flex items-center gap-2 rounded-full border border-[#13241a]/18 bg-[#fafbef] px-5 py-3 text-[13px] font-medium text-[#13241a] transition hover:bg-[#e8eed2] md:hidden"
                  >
                    <FolderOpen className="h-4 w-4 text-[#3b6e44]" />
                    <span>View Archive</span>
                  </button>
                </div>
              ) : (
                <div className="mt-8 grid w-full gap-2.5">
                  {[
                    'Summarize the key points across my documents',
                    'List important deadlines, limits, or numbers',
                    'What policies or rules should I know first?',
                  ].map((prompt, i) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void onAsk(prompt)}
                      className="group flex w-full items-center justify-between gap-4 rounded-[18px] border border-[#13241a]/10 bg-[#fafbef] px-5 py-3.5 text-left text-[14px] text-[#1f3427] shadow-[0_6px_20px_-16px_rgba(19,36,26,0.3)] transition hover:border-[#8da95b]/60 hover:bg-[#edf3dc]"
                    >
                      <span className="flex items-center gap-3">
                        <span className="font-mono-tab flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e4ecd0] text-[10.5px] font-medium text-[#2c4a32]">
                          0{i + 1}
                        </span>
                        <span>{prompt}</span>
                      </span>
                      <ArrowUp className="h-4 w-4 rotate-45 text-[#526255] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#13241a]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="mx-auto max-w-[760px] space-y-8">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="pt-2">
                      <span className="font-mono-tab text-[10.5px] uppercase tracking-[0.14em] text-[#6d854b]">
                        Question
                      </span>
                      <p className="font-serif-ed mt-1.5 text-[27px] font-normal leading-[1.22] tracking-[-0.015em] text-[#13241a]">
                        {msg.content}
                      </p>
                    </div>
                  );
                }

                const isSelectedMsg = inspectedMessage?.id === msg.id;

                return (
                  <article
                    key={msg.id}
                    onClick={() => setFocusedMessageId(msg.id)}
                    className={`cursor-pointer rounded-[26px] border p-6 transition sm:p-7 ${
                      isSelectedMsg
                        ? 'border-[#8da95b]/45 bg-[#fafbef] shadow-[0_18px_42px_-28px_rgba(19,36,26,0.35)]'
                        : 'border-[#13241a]/8 bg-[#fafbef]/75 hover:bg-[#fafbef]'
                    }`}
                  >
                    {msg.rewrittenQuestion &&
                      msg.rewrittenQuestion.trim().toLowerCase() !==
                        msg.content.trim().toLowerCase() && (
                        <p className="mb-3 rounded-full bg-[#eef3dc] px-3 py-1 text-[11.5px] text-[#455c43] inline-block">
                          Search focus:{' '}
                          <span className="font-medium text-[#13241a]">
                            {msg.rewrittenQuestion}
                          </span>
                        </p>
                      )}

                    {msg.isStreaming && !msg.content && (
                      <div className="mb-3 flex items-center gap-2.5 text-[12.5px] font-medium text-[#53743b]">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Retrieving &amp; verifying passages...</span>
                      </div>
                    )}

                    {msg.error ? (
                      <div className="rounded-[16px] border border-[#b84a3c]/30 bg-[#f6deda] px-4 py-3 text-[13.5px] text-[#7a2c22]">
                        {msg.error}
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap text-[15.5px] leading-[1.78] text-[#1c3024]">
                        {msg.content}
                        {msg.isStreaming && (
                          <span className="animate-caret ml-1 inline-block h-4 w-[2px] rounded-full bg-[#d97634] align-middle" />
                        )}
                      </div>
                    )}

                    {!msg.error &&
                      (msg.groundedness ||
                        msg.citations?.length ||
                        typeof msg.latencyMs === 'number') && (
                        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#13241a]/8 pt-4 text-[11.5px]">
                          {msg.groundedness && (
                            <span
                              className={`rounded-full border px-2.5 py-0.5 font-medium ${groundedBadgeClass(
                                msg.groundedness.label,
                              )}`}
                            >
                              {formatGroundedLabel(msg.groundedness.label)}{' '}
                              {Math.round(msg.groundedness.score * 100)}%
                            </span>
                          )}
                          {msg.citations && msg.citations.length > 0 && (
                            <span className="flex flex-wrap items-center gap-1.5">
                              {msg.citations.map((c: Citation, idx: number) => (
                                <button
                                  key={c.chunk_id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleInspectCitation(msg.id, idx);
                                  }}
                                  className={`font-mono-tab rounded-full border px-2 py-0.5 text-[11px] transition ${
                                    isSelectedMsg && focusedCitationIdx === idx
                                      ? 'border-[#13241a] bg-[#13241a] font-semibold text-[#f4f6df]'
                                      : 'border-[#13241a]/14 bg-[#eef2db] text-[#284230] hover:border-[#8da95b] hover:bg-[#dfe9c2]'
                                  }`}
                                >
                                  [{idx + 1}]
                                </button>
                              ))}
                            </span>
                          )}
                          {typeof msg.retrievalLatencyUs === 'number' && (
                            <span className="font-mono-tab text-[#526255]">
                              · {msg.retrievalLatencyUs.toLocaleString()} µs retrieval
                            </span>
                          )}
                          {typeof msg.latencyMs === 'number' && (
                            <span className="font-mono-tab text-[#526255]">
                              · {msg.latencyMs < 10 ? msg.latencyMs.toFixed(1) : Math.round(msg.latencyMs)} ms total
                            </span>
                          )}
                          {msg.retrievalAttempts && msg.retrievalAttempts > 1 && (
                            <span className="font-mono-tab text-[#526255]">
                              · {msg.retrievalAttempts} passes
                            </span>
                          )}
                        </div>
                      )}
                  </article>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Floating Ivory Composer */}
        <div className="shrink-0 px-3.5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-5">
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mx-auto flex max-w-[760px] items-center gap-2 rounded-full border border-[#13241a]/14 bg-[#fafbef] py-1.5 pl-4 pr-1.5 shadow-[0_18px_42px_-24px_rgba(19,36,26,0.4)] transition focus-within:border-[#8da95b] focus-within:ring-2 focus-within:ring-[#c8db7a]/35 sm:gap-3 sm:py-2 sm:pl-5 sm:pr-2"
          >
            <Search className="h-4 w-4 shrink-0 text-[#5e7362]" />
            <input
              ref={inputRef}
              type="text"
              value={question}
              disabled={documents.length === 0 || isQuerying}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                documents.length === 0
                  ? 'Upload a document to begin...'
                  : 'Ask a grounded question...'
              }
              className="min-w-0 w-full bg-transparent text-base text-[#13241a] placeholder:text-[#6e7e71] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 sm:text-[14.5px]"
              aria-label="Ask a question"
            />
            <button
              type="submit"
              disabled={documents.length === 0 || isQuerying || question.trim().length < 3}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#13241a] px-4 text-[12.5px] font-semibold text-[#f4f6df] transition hover:bg-[#23402c] disabled:bg-[#dce2c9] disabled:text-[#6e7e71] sm:px-4.5"
              aria-label="Send question"
            >
              {isQuerying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span className="hidden sm:inline">Ask</span>
                  <ArrowUp className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </form>
        </div>
      </section>

      {/* PANE 3: Right Collapsible Soft Sage Evidence Inspector (slide-over on < xl, inline on xl+) */}
      <aside
        className={`fixed inset-y-0 right-0 z-[70] flex w-[min(360px,92vw)] shrink-0 flex-col border-l border-[#13241a]/12 bg-[#eaf0d9] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl transition-transform duration-300 ease-out xl:static xl:z-auto xl:m-3 xl:ml-0 xl:w-[348px] xl:translate-x-0 xl:rounded-[26px] xl:border xl:pt-0 xl:pb-0 xl:shadow-[0_18px_48px_-30px_rgba(19,36,26,0.35)] ${
          mobileEvidenceOpen ? 'translate-x-0' : 'translate-x-full'
        } ${inspectorOpen ? 'xl:flex' : 'xl:hidden'}`}
        aria-label="Evidence inspector"
      >
        <div className="flex h-[58px] shrink-0 items-center justify-between border-b border-[#13241a]/10 px-5">
          <span className="font-serif-ed text-[20px] font-normal text-[#13241a]">
            Evidence
          </span>
          <button
            type="button"
            onClick={() => {
              setMobileEvidenceOpen(false);
              if (window.matchMedia('(min-width: 1280px)').matches) {
                setInspectorOpen(false);
              }
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#526255] transition hover:bg-[#dce5c4] hover:text-[#13241a]"
            aria-label="Close evidence inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="scroll-touch flex-1 overflow-y-auto p-4 sm:p-5">
            {!inspectedMessage ? (
              <div className="rounded-[20px] border border-[#13241a]/8 bg-[#fafbef]/75 p-5 text-[13px] leading-[1.65] text-[#526255]">
                Supporting quotes, page numbers, match scores, and the sentence-level audit appear
                here as soon as an answer is generated.
              </div>
            ) : (
              <div className="space-y-6">
                {inspectedMessage.groundedness && (
                  <div className="rounded-[22px] border border-[#13241a]/10 bg-[#fafbef] p-4.5">
                    <div className="flex items-baseline justify-between">
                      <span className="font-mono-tab text-[10.5px] uppercase tracking-[0.12em] text-[#526255]">
                        Groundedness Audit
                      </span>
                      <span
                        className={`font-mono-tab text-[16px] font-semibold ${groundedTextClass(
                          inspectedMessage.groundedness.label,
                        )}`}
                      >
                        {Math.round(inspectedMessage.groundedness.score * 100)}%
                      </span>
                    </div>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#e4ead1]">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${groundedBarClass(
                          inspectedMessage.groundedness.label,
                        )}`}
                        style={{
                          width: `${Math.max(5, inspectedMessage.groundedness.score * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="mt-2.5 text-[12.5px] text-[#455648]">
                      {formatGroundedLabel(inspectedMessage.groundedness.label)} against retrieved
                      context chunks.
                    </p>

                    {inspectedMessage.groundedness.unsupported_sentences.length > 0 && (
                      <div className="mt-4 rounded-[16px] border border-[#d97634]/30 bg-[#f9eadc] p-3 text-[12px] text-[#833d12]">
                        <p className="font-semibold">Lower direct source overlap:</p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#733814]">
                          {inspectedMessage.groundedness.unsupported_sentences.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  <span className="font-mono-tab block px-1 text-[10.5px] uppercase tracking-[0.12em] text-[#526255]">
                    Retrieved Sources ({inspectedMessage.citations?.length || 0})
                  </span>

                  {inspectedMessage.citations && inspectedMessage.citations.length > 0 ? (
                    <div className="space-y-3">
                      {inspectedMessage.citations.map((c, idx) => {
                        const highlighted = focusedCitationIdx === idx;
                        return (
                          <div
                            key={c.chunk_id}
                            className={`rounded-[20px] border p-4 transition ${
                              highlighted
                                ? 'border-[#d97634]/55 bg-[#fff6ed] shadow-[0_12px_28px_-18px_rgba(217,118,52,0.45)]'
                                : 'border-[#13241a]/10 bg-[#fafbef]'
                            }`}
                          >
                            <div className="flex items-baseline justify-between gap-2 font-mono-tab text-[11px]">
                              <span className="truncate font-medium text-[#1c3525]">
                                [{idx + 1}] {c.filename}
                                {c.page_number ? ` · p.${c.page_number}` : ''}
                              </span>
                              <span className="shrink-0 font-semibold text-[#c26328]">
                                {(c.score * 100).toFixed(0)}%
                              </span>
                            </div>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e6ecd4]">
                              <div
                                className={`h-full rounded-full ${
                                  highlighted ? 'bg-[#d97634]' : 'bg-[#8da95b]'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(8, c.score * 100))}%` }}
                              />
                            </div>
                            <p className="mt-3 text-[12.5px] leading-[1.62] text-[#35483a]">
                              {c.snippet}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[12.5px] text-[#526255]">No citations returned.</p>
                  )}
                </div>
              </div>
            )}
        </div>
      </aside>
    </div>
  );
}
