import { type MouseEvent, useEffect, useState } from 'react';
import { CheckCircle2, FileText, Layers, ShieldCheck, Sparkles } from 'lucide-react';

const STAGES = [
  {
    id: 'ingest',
    step: '01',
    label: 'Ingest',
    detail: 'PDF · TXT · MD parsed in memory',
    metricLabel: 'Corpus',
    metricValue: '3 files',
    accent: '#9cc49f',
  },
  {
    id: 'chunk',
    step: '02',
    label: 'Chunk',
    detail: '350-tok overlapping windows',
    metricLabel: 'Overlap',
    metricValue: '60 tok',
    accent: '#b7d4b2',
  },
  {
    id: 'rerank',
    step: '03',
    label: 'Rerank',
    detail: 'Hybrid lexical + vector boost',
    metricLabel: 'Recall@1',
    metricValue: '88.9%',
    accent: '#e29e5a',
  },
  {
    id: 'verify',
    step: '04',
    label: 'Verify',
    detail: 'Sentence-level citation check',
    metricLabel: 'Recall@3',
    metricValue: '100%',
    accent: '#efe5ce',
  },
] as const;

const SOURCE_FILES = [
  { name: 'benefits.txt', meta: 'Policy · 5 chunks', bar: 84 },
  { name: 'policies.md', meta: 'Spec · 4 chunks', bar: 68 },
  { name: 'onboarding.pdf', meta: 'Guide · 6 chunks', bar: 96 },
] as const;

interface HeroInfographic3DProps {
  visible: boolean;
}

export default function HeroInfographic3D({ visible }: HeroInfographic3DProps) {
  const [activeStage, setActiveStage] = useState(2);
  const [tilt, setTilt] = useState({ rx: 4, ry: -7 });
  const [isHovering, setIsHovering] = useState(false);

  // Auto-cycle through pipeline stages gently so the infographic stays alive
  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveStage((prev) => (prev + 1) % STAGES.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, []);

  const supportsHoverTilt = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const handleMouseEnter = () => {
    if (!supportsHoverTilt()) return;
    setIsHovering(true);
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!supportsHoverTilt()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 14).toFixed(2)),
      ry: Number((nx * 16).toFixed(2)),
    });
  };

  const handleMouseLeave = () => {
    setIsHovering(false);
    setTilt({ rx: 4, ry: -7 });
  };

  const current = STAGES[activeStage];

  return (
    <div
      className="relative flex h-full w-full items-center justify-center px-4 py-8 sm:p-7 lg:p-10"
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ perspective: '1280px' }}
    >
      {/* Ambient soft radial aura behind the 3D glass stack */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 m-auto h-[72%] w-[78%] rounded-full opacity-55 blur-[72px]"
        style={{
          background:
            'radial-gradient(circle at 38% 35%, rgba(130, 178, 138, 0.36) 0%, rgba(217, 134, 62, 0.16) 52%, transparent 78%)',
        }}
      />

      {/* 3D Interactive Scene Root */}
      <div
        className={`relative w-full max-w-[500px] transition-all duration-700 ${
          visible ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
        } ${!isHovering ? 'hero-3d-idle' : ''}`}
        style={{
          transformStyle: 'preserve-3d',
          transform: isHovering
            ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
            : undefined,
          transition: isHovering ? 'transform 140ms ease-out' : 'transform 700ms cubic-bezier(0.22,1,0.36,1), opacity 700ms ease',
        }}
      >
        {/* LAYER 1 (Rear Depth Plane): Source Files Glass Stack */}
        <div
          className="relative rounded-[26px] border border-[#efe5ce]/18 bg-[#0b1913]/68 p-4 shadow-[0_32px_70px_-24px_rgba(0,0,0,0.68)] backdrop-blur-xl sm:p-5"
          style={{ transform: 'translateZ(-28px) translateY(-14px)' }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono-tab text-[10px] uppercase tracking-[0.14em] text-[#a7c8aa]">
              01 · Source Archive
            </span>
            <span className="font-mono-tab text-[10px] text-[#efe5ce]/65">
              In-memory only
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {SOURCE_FILES.map((file, idx) => {
              const lit = activeStage === 0 || (activeStage === 1 && idx === 1);
              return (
                <div
                  key={file.name}
                  className={`min-w-0 rounded-[14px] border p-2 transition-all duration-500 sm:p-2.5 ${
                    lit
                      ? 'border-[#9cc49f]/55 bg-[#1b3528]/85 shadow-[0_0_24px_-8px_rgba(156,196,159,0.5)]'
                      : 'border-white/10 bg-white/[0.04]'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5 text-[#a7c8aa]" />
                  <p className="mt-1.5 truncate text-[11px] font-medium text-[#f5f0e2]">
                    {file.name}
                  </p>
                  <p className="mt-0.5 truncate font-mono-tab text-[9.5px] text-[#cfd7c8]/60">
                    {file.meta}
                  </p>
                  <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#9cc49f] transition-all duration-700"
                      style={{ width: `${lit ? 100 : file.bar}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Animated SVG Data Flow Beams connecting Layer 1 -> Layer 2 */}
        <svg
          viewBox="0 0 440 46"
          className="pointer-events-none relative z-10 -my-1.5 h-[42px] w-full"
          style={{ transform: 'translateZ(6px)' }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="heroBeamSage" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9cc49f" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#e29e5a" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path
            d="M 78 2 C 78 26, 220 18, 220 44"
            fill="none"
            stroke="url(#heroBeamSage)"
            strokeWidth="1.6"
            strokeDasharray="5 6"
            className="hero-flow-line"
          />
          <path
            d="M 220 2 L 220 44"
            fill="none"
            stroke="url(#heroBeamSage)"
            strokeWidth="2"
            strokeDasharray="5 6"
            className="hero-flow-line"
          />
          <path
            d="M 362 2 C 362 26, 220 18, 220 44"
            fill="none"
            stroke="url(#heroBeamSage)"
            strokeWidth="1.6"
            strokeDasharray="5 6"
            className="hero-flow-line"
          />
          <circle cx="220" cy="41" r="3.5" fill="#e29e5a" className="hero-pulse-dot" />
        </svg>

        {/* LAYER 2 (Center Hero Focal Plane): Interactive RAG Engine + Live Pipeline Curve */}
        <div
          className="relative z-20 rounded-[26px] border border-[#efe5ce]/28 bg-gradient-to-br from-[#12261e]/88 via-[#162d23]/84 to-[#1e3124]/86 p-4 shadow-[0_38px_80px_-24px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,250,238,0.16)] backdrop-blur-2xl sm:p-5"
          style={{ transform: 'translateZ(26px)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#efe5ce]/14 text-[#efe5ce]">
                <Layers className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="font-serif-ed text-[16px] leading-none text-[#f5f0e2]">
                  Retrieval Engine
                </p>
                <p className="mt-0.5 font-mono-tab text-[10px] text-[#cfe0cf]/70">
                  {current.detail}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-mono-tab text-[9.5px] uppercase tracking-[0.12em] text-[#e29e5a]">
                {current.metricLabel}
              </p>
              <p className="font-serif-ed text-[20px] leading-none text-[#f5f0e2]">
                {current.metricValue}
              </p>
            </div>
          </div>

          {/* Mini Animated Recall@1/@2/@3 Infographic SVG */}
          <div className="mt-4 rounded-[16px] border border-white/10 bg-[#091510]/55 px-3 pt-2.5 pb-1.5">
            <div className="mb-1 flex items-center justify-between font-mono-tab text-[9.5px] text-[#cfd7c8]/65">
              <span>Reranked vs. Baseline</span>
              <span className="text-[#e29e5a]">0.38 ms avg</span>
            </div>
            <svg viewBox="0 0 320 72" className="h-[64px] w-full">
              <defs>
                <linearGradient id="heroCurveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#e29e5a" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#e29e5a" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <line x1="16" x2="304" y1="60" y2="60" stroke="rgba(255,255,255,0.12)" />
              <line
                x1="16"
                x2="304"
                y1="26"
                y2="26"
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 4"
              />
              {/* Baseline dotted curve */}
              <path
                d="M 24 44 C 95 40, 118 32, 160 28 C 205 24, 240 20, 296 18"
                fill="none"
                stroke="#84b08a"
                strokeWidth="1.8"
                strokeDasharray="4 4"
              />
              {/* Reranked filled area */}
              <path
                d="M 24 26 C 95 22, 120 14, 160 12 C 205 10, 240 9, 296 8 L 296 60 L 24 60 Z"
                fill="url(#heroCurveFill)"
              />
              {/* Reranked glowing stroke */}
              <path
                d="M 24 26 C 95 22, 120 14, 160 12 C 205 10, 240 9, 296 8"
                fill="none"
                stroke="#e29e5a"
                strokeWidth="2.4"
                strokeLinecap="round"
                className="hero-curve-draw"
              />
              {/* Nodes */}
              <circle cx="24" cy="26" r="3.5" fill="#e29e5a" />
              <circle cx="160" cy="12" r="3.5" fill="#e29e5a" />
              <circle cx="296" cy="8" r="4" fill="#efe5ce" stroke="#e29e5a" strokeWidth="2" />
              <text x="24" y="70" textAnchor="start" className="fill-[#cfd7c8]/65 text-[9px]">
                R@1 · 88.9%
              </text>
              <text x="160" y="70" textAnchor="middle" className="fill-[#cfd7c8]/65 text-[9px]">
                MRR · 0.926
              </text>
              <text x="296" y="70" textAnchor="end" className="fill-[#efe5ce] text-[9px]">
                R@3 · 100%
              </text>
            </svg>
          </div>

          {/* Interactive 4-Step Pipeline Selector */}
          <div className="mt-3.5 grid grid-cols-4 gap-1 sm:gap-1.5">
            {STAGES.map((stage, idx) => {
              const active = idx === activeStage;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setActiveStage(idx)}
                  className={`min-w-0 rounded-[12px] border px-1 py-1.5 text-center transition sm:px-2 ${
                    active
                      ? 'border-[#e29e5a]/55 bg-[#efe5ce]/14 text-[#f5f0e2]'
                      : 'border-white/8 bg-white/[0.03] text-[#cfd7c8]/60 hover:bg-white/[0.08] hover:text-[#f5f0e2]'
                  }`}
                >
                  <span className="block font-mono-tab text-[9px] text-[#e29e5a]">
                    {stage.step}
                  </span>
                  <span className="block text-[10.5px] font-medium">{stage.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* LAYER 3 (Front Floating Plane): Verified Citation Output Pill */}
        <div
          className="relative z-30 mt-3 ml-auto max-w-[340px] rounded-[20px] border border-[#efe5ce]/30 bg-[#f4efe0]/95 p-3.5 text-[#12241b] shadow-[0_30px_65px_-20px_rgba(0,0,0,0.62)] backdrop-blur-xl sm:p-4"
          style={{ transform: 'translateZ(56px)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#234a31]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#3b6e44]" />
              <span>Verified Answer</span>
            </div>
            <span className="font-mono-tab rounded-full bg-[#dce8cc] px-2 py-0.5 text-[9.5px] font-semibold text-[#1e4226]">
              12/12 pass
            </span>
          </div>
          <p className="mt-2 text-[11.5px] leading-[1.48] text-[#1c3226]">
            Every claim maps directly to source text—carryover policy verified on{' '}
            <span className="font-mono-tab rounded bg-[#e8dcc2] px-1 py-0.5 text-[10px] font-semibold text-[#7a3f15]">
              [1] benefits.txt
            </span>
            .
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-[#12241b]/10 pt-2 font-mono-tab text-[9.5px] text-[#455a4c]">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3 text-[#3b6e44]" />
              Grounded 100%
            </span>
            <span className="inline-flex items-center gap-1 text-[#99501e]">
              <Sparkles className="h-3 w-3" />
              Live audit
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
