import { useEffect, useState } from 'react';
import { Menu, Search, Sparkles, X } from 'lucide-react';

export type AppView = 'overview' | 'workspace' | 'benchmarks';

interface TopNavProps {
  activeView: AppView;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenPalette: () => void;
  docCount: number;
}

export default function TopNav({
  activeView,
  onNavigate,
  onOpenPalette,
  docCount,
}: TopNavProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isLightMode = activeView !== 'overview';
  const useSolidSurface = scrolled || isLightMode;

  const navLinkClass = (active: boolean) =>
    `whitespace-nowrap shrink-0 text-[13px] font-medium transition ${
      useSolidSurface
        ? active
          ? 'text-[#13241a]'
          : 'text-[#526255] hover:text-[#13241a]'
        : active
          ? 'text-[#ffffff]'
          : 'text-[#f4f6e8]/85 hover:text-white'
    }`;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-4 pt-3.5 sm:px-6">
      <div
        className={`pointer-events-auto mx-auto flex h-[54px] max-w-[1380px] items-center justify-between gap-4 rounded-full px-4 transition-all duration-300 sm:px-5 ${
          useSolidSurface
            ? 'border border-[#13241a]/12 bg-[#f4f6df]/90 text-[#13241a] shadow-[0_12px_36px_-18px_rgba(15,31,22,0.35)] backdrop-blur-xl'
            : 'border border-[#efe5ce]/22 bg-[#0c1c15]/38 text-[#f5f0e2] shadow-[0_16px_40px_-20px_rgba(0,0,0,0.45)] backdrop-blur-xl'
        }`}
      >
        {/* Left: Brand Lockup (matches video 00:01!) */}
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onNavigate('overview');
          }}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-left"
        >
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full ${
              useSolidSurface ? 'bg-[#13241a] text-[#f4f6df]' : 'bg-[#efe5ce]/18 text-[#efe5ce]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <span className="font-serif-ed text-[19px] font-normal tracking-[-0.01em]">
            RAG Assistant
          </span>
        </button>

        {/* Center: Clean Single-Line Nav Links */}
        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className={navLinkClass(activeView === 'overview')}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => onNavigate('overview', 'workflow')}
            className={navLinkClass(false)}
          >
            Workflow
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className={navLinkClass(activeView === 'workspace')}
          >
            Workspace{docCount > 0 ? ` (${docCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('benchmarks')}
            className={navLinkClass(activeView === 'benchmarks')}
          >
            Benchmarks
          </button>
        </nav>

        {/* Right: Search Icon + White Pill Primary CTA */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenPalette}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              useSolidSurface
                ? 'text-[#13241a]/75 hover:bg-[#13241a]/8 hover:text-[#13241a]'
                : 'text-white/85 hover:bg-white/20 hover:text-white'
            }`}
            aria-label="Open command search"
            title="Search (⌘K)"
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className={`hidden whitespace-nowrap rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition sm:inline-flex ${
              useSolidSurface
                ? 'bg-[#13241a] text-[#f4f6df] hover:bg-[#23402c]'
                : 'bg-[#efe5ce] text-[#102119] hover:bg-[#f8f1e0]'
            }`}
          >
            {activeView === 'workspace' ? 'Upload Docs' : 'Open Workspace'}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className={`flex h-8 w-8 items-center justify-center rounded-full md:hidden ${
              useSolidSurface ? 'text-[#13241a]' : 'text-white'
            }`}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Collapsible mobile dropdown */}
      {menuOpen && (
        <div className="pointer-events-auto mx-auto mt-2 max-w-[360px] rounded-2xl border border-[#13241a]/12 bg-[#f4f6df] p-3 text-[#13241a] shadow-2xl md:hidden">
          {[
            { label: 'Overview', action: () => onNavigate('overview') },
            { label: 'Workflow', action: () => onNavigate('overview', 'workflow') },
            { label: 'Workspace', action: () => onNavigate('workspace') },
            { label: 'Benchmarks', action: () => onNavigate('benchmarks') },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                item.action();
              }}
              className="block w-full rounded-xl px-4 py-2.5 text-left text-[14px] font-medium hover:bg-[#e3ebc9]"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}
