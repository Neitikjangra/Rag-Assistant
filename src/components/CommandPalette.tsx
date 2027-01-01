import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Compass,
  FileText,
  Layers,
  MessageSquare,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { DocumentMetadata } from '../types';
import type { AppView } from './TopNav';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  documents: DocumentMetadata[];
  onNavigate: (view: AppView, sectionId?: string) => void;
  onAskQuestion: (question: string) => void;
  onTriggerUpload: () => void;
}

const SUGGESTIONS = [
  'Summarize the key points across all uploaded documents',
  'List all deadlines, numeric limits, or policy thresholds',
  'What onboarding steps or rules are required first?',
];

export default function CommandPalette({
  open,
  onClose,
  documents,
  onNavigate,
  onAskQuestion,
  onTriggerUpload,
}: CommandPaletteProps) {
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setInput('');
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const trimmed = input.trim();
  const matchedDocs = trimmed
    ? documents.filter((d) => d.filename.toLowerCase().includes(trimmed.toLowerCase()))
    : documents.slice(0, 4);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    onAskQuestion(trimmed);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-[#0f1f16]/55 p-3 pt-[max(1.5rem,env(safe-area-inset-top))] backdrop-blur-md sm:px-4 sm:pt-[12dvh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search and command palette"
    >
      <div
        className="animate-modal-pop w-full max-w-[640px] overflow-hidden rounded-[22px] border border-[#13241a]/15 bg-[#f7f8e8] text-[#13241a] shadow-[0_32px_90px_-24px_rgba(12,26,18,0.55)] sm:rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2.5 border-b border-[#13241a]/10 px-4 py-3.5 sm:gap-3 sm:px-5 sm:py-4"
        >
          <Search className="h-4.5 w-4.5 shrink-0 text-[#6f9141]" />
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question across your documents or jump anywhere..."
            className="min-w-0 w-full bg-transparent text-base text-[#13241a] placeholder:text-[#6d7c6c] focus:outline-none sm:text-[15px]"
          />
          {trimmed.length >= 3 && (
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#13241a] px-4 py-1.5 text-[12px] font-semibold text-[#f4f6df] transition hover:bg-[#23402c]"
            >
              <span>Ask</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#526255] transition hover:bg-[#e3ebc9] sm:h-8 sm:w-8"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </form>

        <div className="scroll-touch max-h-[min(72dvh,560px)] divide-y divide-[#13241a]/8 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          {trimmed.length >= 3 && (
            <div className="p-2">
              <button
                type="button"
                onClick={() => {
                  onAskQuestion(trimmed);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition hover:bg-[#e5edd0]"
              >
                <span className="flex min-w-0 items-center gap-3 text-[13.5px]">
                  <MessageSquare className="h-4 w-4 shrink-0 text-[#d97634]" />
                  <span className="truncate">Ask &ldquo;{trimmed}&rdquo;</span>
                </span>
                <span className="font-mono-tab shrink-0 text-[10.5px] text-[#6d7c6c]">Enter</span>
              </button>
            </div>
          )}

          <div className="p-2">
            <div className="font-mono-tab px-3.5 py-1.5 text-[10px] uppercase tracking-[0.14em] text-[#6d7c6c]">
              Navigate
            </div>
            {[
              { label: 'Overview', icon: Compass, action: () => onNavigate('overview') },
              {
                label: 'Interactive Workflow',
                icon: Layers,
                action: () => onNavigate('overview', 'workflow'),
              },
              { label: 'Document Workspace', icon: MessageSquare, action: () => onNavigate('workspace') },
              { label: 'Upload Documents', icon: Upload, action: () => onTriggerUpload() },
            ].map(({ label, icon: Icon, action }) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  action();
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#24382b] transition hover:bg-[#e5edd0]"
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 text-[#6f9141]" />
                  <span>{label}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[#7a8a78]" />
              </button>
            ))}
          </div>

          {matchedDocs.length > 0 && (
            <div className="p-2">
              <div className="font-mono-tab px-3.5 py-1.5 text-[10px] uppercase tracking-[0.14em] text-[#6d7c6c]">
                Archive ({documents.length})
              </div>
              {matchedDocs.map((doc) => (
                <button
                  key={doc.doc_id}
                  type="button"
                  onClick={() => {
                    onNavigate('workspace');
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-left text-[13px] text-[#24382b] transition hover:bg-[#e5edd0]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#d97634]" />
                    <span className="truncate">{doc.filename}</span>
                  </span>
                  <span className="font-mono-tab shrink-0 text-[11px] text-[#6d7c6c]">
                    {doc.doc_type.toUpperCase()} · {doc.num_chunks} ch
                  </span>
                </button>
              ))}
            </div>
          )}

          {!trimmed && (
            <div className="p-2">
              <div className="font-mono-tab px-3.5 py-1.5 text-[10px] uppercase tracking-[0.14em] text-[#6d7c6c]">
                Suggested Prompts
              </div>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    onAskQuestion(s);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-left text-[13px] text-[#526255] transition hover:bg-[#e5edd0] hover:text-[#13241a]"
                >
                  <span className="truncate">{s}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#7a8a78]" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
