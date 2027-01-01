import { useEffect, useState } from 'react';
import { Menu, Search, X } from 'lucide-react';
import { VoqrienLogo } from './VoqrienLogo';

export type AppView = 'overview' | 'workspace';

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 768) setMenuOpen(false);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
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
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 sm:pt-3.5">
      <div
        className={`pointer-events-auto mx-auto flex h-[52px] max-w-[1380px] items-center justify-between gap-2 rounded-full px-3.5 transition-all duration-300 sm:h-[54px] sm:gap-4 sm:px-5 ${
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
          className="flex shrink-0 items-center whitespace-nowrap text-left transition-opacity hover:opacity-90"
        >
          <VoqrienLogo tone={useSolidSurface ? 'dark' : 'light'} size="md" />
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
        </nav>

        {/* Right: Search Icon + White Pill Primary CTA */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenPalette}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition sm:h-8 sm:w-8 ${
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
            className={`flex h-9 w-9 items-center justify-center rounded-full md:hidden ${
              useSolidSurface ? 'text-[#13241a]' : 'text-white'
            }`}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Collapsible mobile dropdown */}
      {menuOpen && (
        <div className="scroll-touch pointer-events-auto mx-auto mt-2 max-h-[75dvh] w-full max-w-[380px] overflow-y-auto rounded-2xl border border-[#13241a]/12 bg-[#f4f6df]/98 p-3 text-[#13241a] shadow-2xl backdrop-blur-xl md:hidden">
          {[
            { label: 'Overview', active: activeView === 'overview', action: () => onNavigate('overview') },
            { label: 'Workflow', active: false, action: () => onNavigate('overview', 'workflow') },
            {
              label: `Workspace${docCount > 0 ? ` (${docCount})` : ''}`,
              active: activeView === 'workspace',
              action: () => onNavigate('workspace'),
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                item.action();
              }}
              className={`block w-full rounded-xl px-4 py-3 text-left text-[14.5px] font-medium transition ${
                item.active ? 'bg-[#e3ebc9] text-[#102419]' : 'hover:bg-[#e8eed4]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigate('workspace');
            }}
            className="mt-2 block w-full rounded-full bg-[#13241a] px-4 py-2.5 text-center text-[13.5px] font-semibold text-[#f4f6df] transition hover:bg-[#23402c] sm:hidden"
          >
            {activeView === 'workspace' ? 'Upload Docs' : 'Open Workspace'}
          </button>
        </div>
      )}
    </header>
  );
}
