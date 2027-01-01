import { type FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Layers,
  Lock,
  Search,
  Sparkles,
} from 'lucide-react';
import amberFieldImg from '../assets/images/rag_amber_library_1798827716839.jpg';
import heroConservatoryImg from '../assets/images/rag_hero_archive_1798827716211.jpg';
import meadowMossImg from '../assets/images/rag_semantic_layers_1798827716928.jpg';
import glassStonesImg from '../assets/images/rag_citation_prisms_1798827717541.jpg';
import HeroInfographic3D from './HeroInfographic3D';
import { BlurHeadline, CountUpValue, useInView } from './MotionPrimitives';
import { VoqrienLogo, VoqrienMark } from './VoqrienLogo';

interface ReferenceLandingProps {
  onOpenWorkspace: () => void;
  onOpenBenchmarks: () => void;
  onOpenPalette: () => void;
  onSubmitSearch: (question: string) => void;
  onNavigateSection: (sectionId: string) => void;
}

const STEPPER_ITEMS = [
  {
    id: 'ingest',
    title: 'In-Memory Ingestion',
    icon: FileText,
    bullets: [
      'Instant PDF, TXT, and Markdown parsing with file validation',
      'Duplicate checksum detection keeps your index spotless',
      'Zero raw document copies persisted to disk',
      'Clear status feedback for every uploaded file',
    ],
    cta: 'Upload in Workspace',
  },
  {
    id: 'chunk',
    title: 'Context-Aware Chunking',
    icon: Layers,
    bullets: [
      '350-token overlapping windows preserve full policies and figures',
      'Retains original filenames and exact PDF page references',
      '60-token overlap ensures zero dropped facts across boundaries',
      'Instant incremental deletion updates the index cleanly',
    ],
    cta: 'Inspect Architecture',
  },
  {
    id: 'rerank',
    title: 'Hybrid Reranking',
    icon: Sparkles,
    bullets: [
      'Query rewrite expands shorthand phrasing before vector search',
      'Lexical-semantic scoring boosts exact evidence to rank #1',
      'Reaches 88.9% Recall@1 and 100% Recall@3 on reference docs',
      '0.38 ms average retrieval latency from query to rerank',
    ],
    cta: 'View Benchmarks',
  },
  {
    id: 'audit',
    title: 'Grounded Verification',
    icon: Lock,
    bullets: [
      'Every generated sentence is checked against retrieved passages',
      'Low-support phrasing is flagged openly instead of hidden',
      'Automatic retry widens search when initial evidence is thin',
      'One-click archive wipe clears all session documents immediately',
    ],
    cta: 'Open Evidence Studio',
  },
];

const SHOWCASE_THUMBS = [
  {
    id: 'pdf',
    num: '01',
    label: 'PDF Reports',
    caption: 'Page-accurate extraction across handbooks, contracts, and onboarding guides.',
    img: heroConservatoryImg,
  },
  {
    id: 'md',
    num: '02',
    label: 'Markdown Specs',
    caption: 'Strips noisy syntax while preserving rules, headings, and crisp searchable phrasing.',
    img: glassStonesImg,
  },
  {
    id: 'txt',
    num: '03',
    label: 'Plain Text Notes',
    caption: 'Fast ingestion for policy sheets, meeting transcripts, and internal reference notes.',
    img: meadowMossImg,
  },
];

const DOC_HIGHLIGHTS = [
  {
    num: '01',
    metric: 0.926,
    decimals: 3,
    suffix: '',
    tag: 'Mean Reciprocal Rank',
    title: 'Ranked precision across every query.',
    copy: 'Hybrid reranking consistently places the exact supporting source at the top of the list across exact, numeric, and paraphrased questions.',
    sub: 'Validated across all 9 reference evaluation queries over benefits.txt, policies.md, and onboarding.pdf.',
  },
  {
    num: '02',
    metric: 100,
    decimals: 0,
    suffix: '%',
    tag: 'Recall@3 Verified',
    title: 'Never miss the passage that matters.',
    copy: 'Every single evaluation query surfaces its ground-truth source inside the top three retrieved passages before answer synthesis begins.',
    sub: 'Measured directly inside the live isolated benchmark harness with zero mocked results.',
  },
  {
    num: '03',
    metric: 0.38,
    decimals: 2,
    suffix: ' ms',
    tag: 'Retrieval Latency',
    title: 'Instant context before you blink.',
    copy: 'Local unigram and bigram cosine scoring completes retrieval and reranking in under half a millisecond on the reference archive.',
    sub: 'Streaming responses begin immediately while keeping citations aligned to every generated claim.',
  },
];

const USE_CASE_SLIDES = [
  {
    num: '01',
    tone: 'sage' as const,
    quote:
      'Review multi-page employee handbooks and benefits guides in seconds—with every dollar limit and carryover policy linked back to the exact paragraph.',
    label: 'Policy & Benefits Review',
    image: heroConservatoryImg,
  },
  {
    num: '02',
    tone: 'amber' as const,
    quote:
      'Scope your inquiry to a single contract or spec file so unrelated clauses never bleed into answers during critical sign-off checks.',
    label: 'Contract & Spec Research',
    image: glassStonesImg,
  },
  {
    num: '03',
    tone: 'sage' as const,
    quote:
      'Turn dense onboarding PDFs into calm, step-by-step answers while confirming every instruction directly in the side-by-side Evidence rail.',
    label: 'Onboarding & Operations',
    image: meadowMossImg,
  },
  {
    num: '04',
    tone: 'amber' as const,
    quote:
      'Parse sensitive text notes strictly in memory with zero leftover raw binaries on disk—and wipe the full index with one click when finished.',
    label: 'Private Research Archives',
    image: amberFieldImg,
  },
];

export default function ReferenceLanding({
  onOpenWorkspace,
  onOpenBenchmarks,
  onOpenPalette,
  onSubmitSearch,
  onNavigateSection,
}: ReferenceLandingProps) {
  const [heroMounted, setHeroMounted] = useState(false);
  const [heroQuery, setHeroQuery] = useState('');
  const [closingQuery, setClosingQuery] = useState('');
  const [activeThumb, setActiveThumb] = useState(0);
  const [activeHighlight, setActiveHighlight] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [activeStory, setActiveStory] = useState(0);
  const [orbitSlide, setOrbitSlide] = useState(0);

  const chatView = useInView(0.2);
  const toolkitView = useInView(0.18);
  const miniChartsView = useInView(0.2);
  const connectView = useInView(0.2);
  const showcaseView = useInView(0.2);
  const fieldCardView = useInView(0.2);
  const stepperView = useInView(0.18);
  const storyView = useInView(0.2);
  const mobileView = useInView(0.22);
  const closingView = useInView(0.22);

  useEffect(() => {
    const id = requestAnimationFrame(() => setHeroMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const handleHeroSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = heroQuery.trim();
    if (!trimmed) {
      onOpenWorkspace();
      return;
    }
    onSubmitSearch(trimmed);
  };

  const handleClosingSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = closingQuery.trim();
    if (!trimmed) {
      onOpenWorkspace();
      return;
    }
    onSubmitSearch(trimmed);
  };

  // Curved bezier rail Y positions for the 4 stepper buttons (0..3)
  const stepPositions = [18, 40, 62, 84];
  const activeStepY = stepPositions[activeStep];
  const activeCurveX = 50 - Math.sin((activeStep / 3) * Math.PI) * 26;

  const currentHighlight = DOC_HIGHLIGHTS[activeHighlight];
  const currentStep = STEPPER_ITEMS[activeStep];
  const currentStory = USE_CASE_SLIDES[activeStory];

  return (
    <div className="w-full overflow-x-clip bg-[#0f1f16]">
      {/* ================================================================
          01. SPLIT-SCREEN HERO (00:00 – 00:04)
          Left: Luminous sage-moss gradient, serif blur-reveal, ask pill
          Right: Full-height conservatory photo, floating glass tags
          ================================================================ */}
      <section className="relative grid min-h-[100svh] w-full md:grid-cols-[1.04fr_0.96fr] lg:grid-cols-[1.06fr_0.94fr]">
        {/* Left Smoked Pine, Mineral Celadon & Champagne-Amber Canvas */}
        <div className="sage-hero-canvas relative flex flex-col justify-between overflow-hidden px-6 pt-24 pb-10 sm:px-10 sm:pt-28 lg:px-16 lg:pb-16">
          {/* Soft breathing mineral celadon light beam (right-mid) */}
          <div
            className="sage-breathe-orb pointer-events-none absolute top-[12%] -right-24 h-[440px] w-[460px] rounded-full blur-[95px]"
            style={{
              background:
                'radial-gradient(circle, rgba(132, 176, 138, 0.42) 0%, rgba(72, 114, 86, 0.14) 50%, transparent 74%)',
            }}
          />
          {/* Subtle warm champagne-amber rim glow echoing the amber horizon & hero oak tones */}
          <div
            className="pointer-events-none absolute -bottom-24 right-[6%] h-[300px] w-[360px] rounded-full blur-[88px]"
            style={{
              background:
                'radial-gradient(circle, rgba(222, 152, 78, 0.32) 0%, rgba(188, 108, 48, 0.08) 54%, transparent 76%)',
            }}
          />
          {/* Ultra-fine right seam vignette blending smoothly into the hero studio photograph */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#0a1812]/35 to-transparent"
          />

          <div className="relative z-10 mt-auto max-w-[600px] pt-16 lg:pt-24">
            <BlurHeadline
              as="h1"
              text="Your documents, finally clear."
              visible={heroMounted}
              staggerMs={85}
              className="font-serif-ed text-[clamp(3.1rem,6.2vw,5.4rem)] font-normal leading-[0.98] tracking-[-0.025em] text-[#f5f0e2]"
            />

            <p
              className="rise-reveal mt-6 max-w-[46ch] text-[15px] leading-[1.68] text-[#dde4d6]/88 sm:text-[16px]"
              data-visible={heroMounted ? 'true' : 'false'}
              style={{ transitionDelay: '340ms' }}
            >
              Calm, instant answers anchored strictly to your uploaded PDF, TXT, and Markdown
              files. Every claim is cited to the page and verified sentence by sentence.
            </p>

            {/* Smoked Pine Glass Pill Ask Bar + Warm Champagne Ivory CTA Button */}
            <form
              onSubmit={handleHeroSubmit}
              className="rise-reveal hero-pill-glass mt-9 flex w-full max-w-[520px] items-center gap-2 rounded-full p-1.5 pl-5 transition focus-within:border-[#e6c993]/60"
              data-visible={heroMounted ? 'true' : 'false'}
              style={{ transitionDelay: '460ms' }}
            >
              <Search className="h-4 w-4 shrink-0 text-[#cbb98f]/85" />
              <input
                type="text"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="Ask a question across your documents..."
                className="w-full bg-transparent text-[13.5px] text-[#f7f3e8] placeholder:text-[#d5dace]/62 focus:outline-none"
                aria-label="Ask a question across your documents"
              />
              <button
                type="submit"
                className="shrink-0 whitespace-nowrap rounded-full bg-[#efe5ce] px-5 py-2.5 text-[12.5px] font-semibold text-[#102119] shadow-[0_8px_20px_-8px_rgba(0,0,0,0.45)] transition hover:bg-[#f8f1e0]"
              >
                Ask now
              </button>
            </form>

            <div
              className="rise-reveal mt-5 flex flex-wrap items-center gap-5 text-[12px] text-[#d8e0d2]/82"
              data-visible={heroMounted ? 'true' : 'false'}
              style={{ transitionDelay: '580ms' }}
            >
              <button
                type="button"
                onClick={onOpenPalette}
                className="font-mono-tab border-b border-[#e6c993]/40 pb-0.5 text-[#ece2c8] transition hover:border-[#f5e7c4] hover:text-white"
              >
                ⌘K Command Search
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('toolkit')}
                className="transition hover:text-[#f5f0e2]"
              >
                See verified metrics ↓
              </button>
            </div>
          </div>
        </div>

        {/* Right Full-Height Research Desk Photo + Interactive 3D RAG Infographics */}
        <div className="relative flex min-h-[480px] items-center justify-center overflow-hidden bg-[#0e1e17] md:min-h-[100svh]">
          <img
            src={heroConservatoryImg}
            alt="Minimalist document research desk with linen-bound reports, frosted sage glass divider, and forest-green library shelves"
            referrerPolicy="no-referrer"
            className={`absolute inset-0 h-full w-full object-cover object-center transition-transform duration-[1600ms] ease-out ${
              heroMounted ? 'scale-100' : 'scale-105'
            }`}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0b1913]/82 via-[#11261d]/62 to-[#0b1913]/84" />
          <div className="relative z-10 w-full pt-14 md:pt-16">
            <HeroInfographic3D visible={heroMounted} />
          </div>
        </div>
      </section>

      {/* ================================================================
          02. DEEP FOREST CONVERSATIONAL SHOWCASE (00:05 – 00:08)
          ================================================================ */}
      <section
        ref={chatView.ref}
        className="relative overflow-hidden bg-[#0f1f16] px-6 py-24 sm:px-10 sm:py-32"
      >
        <div className="mx-auto max-w-[920px] text-center">
          <BlurHeadline
            text="Answers grounded in your exact documents."
            visible={chatView.visible}
            staggerMs={70}
            className="font-serif-ed mx-auto max-w-[16ch] text-[clamp(2.4rem,5vw,4.2rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[#f4f6e8]"
          />
          <p
            className="rise-reveal mx-auto mt-5 max-w-[50ch] text-[15px] leading-[1.68] text-[#c7d3c2]"
            data-visible={chatView.visible ? 'true' : 'false'}
            style={{ transitionDelay: '320ms' }}
          >
            Ask naturally across policies, guides, and PDFs. Retrieval rewrites shorthand, ranks
            the strongest passages, and audits every claim automatically.
          </p>
        </div>

        {/* Staggered Floating Conversation Bubbles */}
        <div className="mx-auto mt-14 flex max-w-[780px] flex-col gap-5">
          {/* User Prompt 1 */}
          <div
            className="bubble-pop self-center rounded-full border border-white/15 bg-[#1a2f21] px-5 py-2.5 text-[13.5px] text-[#f4f6e8] shadow-lg"
            data-visible={chatView.visible ? 'true' : 'false'}
            style={{ transitionDelay: '380ms' }}
          >
            What are the carryover limits in <span className="text-[#c8db7a]">benefits.txt</span>?
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {/* Assistant Bubble */}
            <div
              className="bubble-pop rounded-2xl border border-[#c8db7a]/25 bg-[#1e3525] p-5 text-left text-[13.5px] leading-[1.6] text-[#eef2df] shadow-xl"
              data-visible={chatView.visible ? 'true' : 'false'}
              style={{ transitionDelay: '600ms' }}
            >
              <p>
                Matched directly in <strong className="text-[#f8f9ee]">benefits.txt</strong> [1].
                Supporting excerpt is ready inside the Evidence Inspector with a verified
                groundedness score.
              </p>
              <div className="font-mono-tab mt-3 flex items-center gap-2 text-[10.5px] text-[#b9cc93]">
                <span>VOQRIEN</span>
                <span>·</span>
                <span>Citation [1]</span>
              </div>
            </div>

            {/* Follow-up User Bubble */}
            <div
              className="bubble-pop self-end rounded-2xl border border-white/12 bg-[#233a29] p-5 text-left text-[13.5px] leading-[1.6] text-[#eef2df] shadow-xl"
              data-visible={chatView.visible ? 'true' : 'false'}
              style={{ transitionDelay: '820ms' }}
            >
              <p>
                Now restrict answers to <strong className="text-[#e6bc84]">policies.md</strong>{' '}
                only and verify every deadline mentioned.
              </p>
              <div className="font-mono-tab mt-3 text-[10.5px] text-[#c7d3c2]/75">
                Scoped inquiry · 1 selected file
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          03. CREAM TOOLKIT & ANIMATED SVG CHARTS (00:09 – 00:16)
          ================================================================ */}
      <section
        id="toolkit"
        ref={toolkitView.ref}
        className="relative overflow-hidden bg-gradient-to-b from-[#0f1f16] via-[#1c3222] to-[#0f1f16] px-5 py-24 sm:px-8 sm:py-32"
      >
        {/* Soft diffused moss ambient halo */}
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 h-[540px] w-[960px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[130px]"
          style={{
            background: 'radial-gradient(circle, rgba(168,196,102,0.22) 0%, transparent 72%)',
          }}
        />

        <div className="relative z-10 mx-auto max-w-[1160px]">
          <div className="mx-auto max-w-[600px] text-center">
            <BlurHeadline
              text="A complete toolkit for verified answers."
              visible={toolkitView.visible}
              staggerMs={70}
              className="font-serif-ed text-[clamp(2.3rem,4.6vw,3.9rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[#f4f6e8]"
            />
            <p className="mt-4 text-[14.5px] leading-[1.65] text-[#c7d3c2]">
              Measured live on the isolated reference corpus—combining fast cosine retrieval,
              hybrid reranking, and automated groundedness checks.
            </p>
          </div>

          {/* Wide Cream Card: Animated Count-Up + SVG Clip-Path Drawn Area Chart */}
          <div
            className="rise-reveal mt-12 grid items-center gap-8 rounded-[28px] bg-[#f4f6df] p-7 text-[#13241a] shadow-[0_32px_90px_-30px_rgba(0,0,0,0.65)] sm:p-10 lg:grid-cols-[0.82fr_1.18fr]"
            data-visible={toolkitView.visible ? 'true' : 'false'}
          >
            <div className="flex flex-col justify-between">
              <div>
                <div className="font-serif-ed text-[clamp(3.4rem,6vw,5rem)] font-normal leading-none tracking-[-0.03em] text-[#13241a]">
                  <CountUpValue target={100} visible={toolkitView.visible} suffix="%" />
                </div>
                <p className="mt-4 max-w-[30ch] text-[16px] font-medium leading-[1.4] text-[#13241a]">
                  Recall@3 with hybrid query rewriting &amp; reranking.
                </p>
                <p className="mt-3 max-w-[34ch] text-[13.5px] leading-[1.6] text-[#526255]">
                  Every evaluation question across benefits, policies, and onboarding surfaces the
                  right source file inside the top three passages.
                </p>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-2.5 text-[11.5px] text-[#526255]">
                <span className="rounded-full bg-[#e3ebc9] px-3 py-1 font-semibold tracking-[0.08em] text-[#183021]">
                  VOQRIEN
                </span>
                <span>9/9 reference queries hit</span>
              </div>
            </div>

            {/* Animated SVG Area Comparison Chart */}
            <div className="relative">
              <div className="font-mono-tab mb-2 flex items-center justify-between text-[11px] text-[#6d7c6c]">
                <span>Recall Curve</span>
                <span>Reranked vs. Baseline</span>
              </div>

              <div
                className="chart-draw relative w-full"
                data-visible={toolkitView.visible ? 'true' : 'false'}
              >
                <svg viewBox="0 0 540 240" className="h-auto w-full overflow-visible">
                  <defs>
                    <linearGradient id="amberFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#d97a34" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#d97a34" stopOpacity="0.02" />
                    </linearGradient>
                    <linearGradient id="sageFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7b9e4b" stopOpacity="0.38" />
                      <stop offset="100%" stopColor="#7b9e4b" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {/* Soft horizontal gridlines */}
                  {[40, 90, 140, 190].map((y) => (
                    <line
                      key={y}
                      x1="28"
                      y1={y}
                      x2="520"
                      y2={y}
                      stroke="rgba(19,36,26,0.08)"
                      strokeDasharray="3 4"
                    />
                  ))}

                  {/* Baseline sage curve */}
                  <path
                    d="M28,158 C120,148 180,122 270,118 C360,114 420,96 516,74 L516,204 L28,204 Z"
                    fill="url(#sageFill)"
                  />
                  <path
                    d="M28,158 C120,148 180,122 270,118 C360,114 420,96 516,74"
                    fill="none"
                    stroke="#6f9141"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />

                  {/* Reranked amber curve */}
                  <path
                    d="M28,128 C110,94 180,76 270,74 C360,72 420,44 516,32 L516,204 L28,204 Z"
                    fill="url(#amberFill)"
                  />
                  <path
                    d="M28,128 C110,94 180,76 270,74 C360,72 420,44 516,32"
                    fill="none"
                    stroke="#d97634"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />

                  {/* Data nodes */}
                  <circle cx="28" cy="128" r="4.5" fill="#d97634" />
                  <circle cx="270" cy="74" r="4.5" fill="#d97634" />
                  <circle cx="516" cy="32" r="5" fill="#d97634" />
                  <circle cx="516" cy="74" r="4.5" fill="#6f9141" />

                  {/* Axis labels */}
                  <text x="28" y="226" fontSize="11" fill="#526255" fontFamily="JetBrains Mono">
                    Recall@1 (88.9%)
                  </text>
                  <text
                    x="270"
                    y="226"
                    fontSize="11"
                    fill="#526255"
                    textAnchor="middle"
                    fontFamily="JetBrains Mono"
                  >
                    Recall@2 (88.9%)
                  </text>
                  <text
                    x="516"
                    y="226"
                    fontSize="11"
                    fill="#13241a"
                    textAnchor="end"
                    fontFamily="JetBrains Mono"
                  >
                    Recall@3 (100%)
                  </text>
                </svg>

                {/* Floating pill labels (matches 00:12!) */}
                <span className="absolute top-[12%] right-[16%] rounded-full bg-[#d97634] px-3 py-1 text-[11px] font-medium text-white shadow-sm">
                  Reranked · 0.926 MRR
                </span>
                <span className="absolute top-[42%] right-[10%] rounded-full bg-[#7c9f4c] px-3 py-1 text-[11px] font-medium text-white shadow-sm">
                  Vector Baseline
                </span>
              </div>
            </div>
          </div>

          {/* Two Lower Cream Cards: Radial Pie Sweep + Rising Slope Area Chart */}
          <div ref={miniChartsView.ref} className="mt-5 grid gap-5 md:grid-cols-2">
            {/* Left Card: Avg Retrieval + Radial Gauge Sweep */}
            <div
              className="rise-reveal grid items-center gap-6 rounded-[28px] bg-[#f4f6df] p-7 text-[#13241a] sm:grid-cols-[1fr_0.9fr] sm:p-8"
              data-visible={miniChartsView.visible ? 'true' : 'false'}
            >
              <div>
                <div className="font-serif-ed text-[clamp(2.4rem,4vw,3.4rem)] font-normal leading-none tracking-[-0.03em]">
                  <CountUpValue
                    target={0.38}
                    decimals={2}
                    visible={miniChartsView.visible}
                    suffix=" ms"
                  />
                </div>
                <p className="mt-3 text-[16px] font-medium">Average retrieval</p>
                <p className="mt-2 text-[13px] leading-[1.58] text-[#526255]">
                  Local TF-IDF cosine search returns ranked chunks in under half a millisecond.
                </p>
                <p className="font-mono-tab mt-4 text-[11px] text-[#6d7c6c]">
                  12 / 12 pipeline tests pass
                </p>
              </div>

              <div className="flex items-center justify-center">
                <svg viewBox="0 0 160 160" className="h-36 w-36 -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r="62"
                    fill="#eaf0d5"
                    stroke="rgba(19,36,26,0.12)"
                    strokeWidth="2"
                  />
                  <circle
                    cx="80"
                    cy="80"
                    r="48"
                    fill="none"
                    stroke="#6f9141"
                    strokeWidth="16"
                    strokeDasharray={2 * Math.PI * 48}
                    strokeDashoffset={
                      miniChartsView.visible ? 2 * Math.PI * 48 * 0.111 : 2 * Math.PI * 48
                    }
                    strokeLinecap="round"
                    style={{ transition: 'stroke-dashoffset 1300ms cubic-bezier(0.22,1,0.36,1)' }}
                  />
                  <text
                    x="80"
                    y="85"
                    textAnchor="middle"
                    fill="#13241a"
                    fontSize="16"
                    fontFamily="JetBrains Mono"
                    transform="rotate(90 80 80)"
                  >
                    88.9%
                  </text>
                </svg>
              </div>
            </div>

            {/* Right Card: Rising Area Slope */}
            <div
              className="rise-reveal flex flex-col justify-between rounded-[28px] bg-[#f4f6df] p-7 text-[#13241a] sm:p-8"
              data-visible={miniChartsView.visible ? 'true' : 'false'}
              style={{ transitionDelay: '140ms' }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-serif-ed text-[clamp(2.4rem,4vw,3.4rem)] font-normal leading-none tracking-[-0.03em]">
                    12 / 12
                  </div>
                  <p className="mt-3 text-[16px] font-medium">Verified checks</p>
                  <p className="mt-1.5 text-[13px] leading-[1.58] text-[#526255]">
                    Unit &amp; pipeline assertions across loaders, chunking, embeddings, and audit.
                  </p>
                </div>
                <span className="font-mono-tab shrink-0 text-[11px] uppercase tracking-[0.1em] text-[#6d7c6c]">
                  Suite
                </span>
              </div>

              <div
                className="chart-draw relative mt-6"
                data-visible={miniChartsView.visible ? 'true' : 'false'}
                style={{ transitionDelay: '220ms' }}
              >
                <svg viewBox="0 0 360 92" className="h-auto w-full">
                  <defs>
                    <linearGradient id="slopeSage" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#86a850" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#86a850" stopOpacity="0.04" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0,78 C90,62 180,38 360,12 L360,92 L0,92 Z"
                    fill="url(#slopeSage)"
                  />
                  <path
                    d="M0,78 C90,62 180,38 360,12"
                    fill="none"
                    stroke="#6f9141"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <circle cx="352" cy="14" r="4" fill="#13241a" />
                </svg>
                <span className="absolute top-2 left-[40%] rounded-full bg-[#e3ebc9] px-2.5 py-0.5 font-mono-tab text-[10.5px] font-medium text-[#1b3322]">
                  MRR 0.926
                </span>
              </div>
            </div>
          </div>

          {/* Quiet Capability Strip (mirrors bottom sponsor row, strictly real capabilities) */}
          <div className="mt-12 flex flex-wrap items-center justify-center gap-x-10 gap-y-4 text-[12px] uppercase tracking-[0.16em] text-[#c7d3c2]/55">
            <span>PDF Extraction</span>
            <span>Markdown Parsing</span>
            <span>TF-IDF Vectors</span>
            <span>Hybrid Reranking</span>
            <span>Grounded Audit</span>
          </div>
        </div>
      </section>

      {/* ================================================================
          04. AMBER HORIZON -> CREAM CONNECTED SHOWCASE (00:17 – 00:24)
          ================================================================ */}
      <section
        ref={connectView.ref}
        className="horizon-dark-to-cream relative px-5 pt-44 pb-24 sm:px-8 sm:pt-56 sm:pb-32"
      >
        <div className="mx-auto max-w-[1160px]">
          <div className="mx-auto max-w-[540px] text-center">
            <BlurHeadline
              text="Connected to the documents you trust."
              visible={connectView.visible}
              staggerMs={70}
              className="font-serif-ed text-[clamp(2.4rem,5vw,4.1rem)] font-normal leading-[1.04] tracking-[-0.02em] text-[#13241a]"
            />
            <p className="mt-4 text-[14.5px] leading-[1.65] text-[#526255]">
              Upload, scope, and cross-reference your entire knowledge base inside one serene
              workspace.
            </p>
          </div>

          {/* Sunlit Moss Backdrop Holding 3 Sliding Cream Cards */}
          <div className="relative mt-14 overflow-hidden rounded-[28px] bg-[#55743c] p-6 sm:p-10">
            <img
              src={meadowMossImg}
              alt="Layered sage-tinted glass index sheets over warm ivory archival folios on a matte olive desk"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-88"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1f3422]/68 via-[#1f3422]/22 to-transparent" />

            <div className="relative z-10 grid items-center gap-8 lg:grid-cols-[0.75fr_1.25fr]">
              <div className="text-[#f8f9ee]">
                <h3 className="font-serif-ed text-[clamp(1.7rem,2.8vw,2.4rem)] font-normal leading-[1.16]">
                  Scope searches to exact files for sharper answers.
                </h3>
                <ul className="mt-6 space-y-2.5 text-[13px] text-[#eef2df]/90">
                  <li>PDF manuals &amp; contracts</li>
                  <li>Markdown guides &amp; policies</li>
                  <li>Plain text notes &amp; transcripts</li>
                </ul>

                <div className="mt-7 flex items-center gap-2">
                  {[0, 1].map((idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setOrbitSlide(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        orbitSlide === idx ? 'w-10 bg-[#f8f9ee]' : 'w-4 bg-white/40 hover:bg-white/70'
                      }`}
                      aria-label={`View slide ${idx + 1}`}
                    />
                  ))}
                </div>
              </div>

              {/* Sliding Trio of Soft Cream Cards */}
              <div className="overflow-hidden">
                <div
                  className="flex gap-4 transition-transform duration-700 ease-out"
                  style={{ transform: `translate3d(-${orbitSlide * 46}%, 0, 0)` }}
                >
                  {/* Card 1: Index Coverage Calendar Grid */}
                  <div className="w-[260px] shrink-0 rounded-2xl bg-[#f1f5d6]/95 p-5 text-[#13241a] shadow-xl sm:w-[272px]">
                    <div className="flex items-center justify-between text-[13px] font-medium">
                      <span>Archive Index</span>
                      <span className="font-mono-tab text-[11px] text-[#526255]">Active</span>
                    </div>
                    <div className="mt-5 grid grid-cols-7 gap-2">
                      {Array.from({ length: 28 }).map((_, i) => (
                        <span
                          key={i}
                          className={`aspect-square rounded-full ${
                            i % 5 === 0
                              ? 'bg-[#d97634]/75'
                              : i % 3 === 0
                                ? 'bg-[#7d9c4b]/75'
                                : 'bg-[#d6debb]'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="mt-4 text-[12px] text-[#526255]">
                      Checksum-verified chunks stay clean without duplicates.
                    </p>
                  </div>

                  {/* Card 2: Connected Sources Orbit */}
                  <div className="relative flex w-[260px] shrink-0 flex-col items-center justify-center rounded-2xl bg-[#f1f5d6]/95 p-5 text-[#13241a] shadow-xl sm:w-[272px]">
                    <div className="relative flex h-44 w-44 items-center justify-center">
                      <div className="h-36 w-36 rounded-full border border-dashed border-[#6f9141]/45" />
                      <div className="animate-slow-orbit absolute inset-2">
                        <span className="animate-slow-orbit-reverse absolute top-0 left-1/2 -translate-x-1/2 rounded-full bg-[#13241a] px-2.5 py-1 font-mono-tab text-[9.5px] text-[#f4f6df]">
                          PDF
                        </span>
                        <span className="animate-slow-orbit-reverse absolute right-0 bottom-5 rounded-full bg-[#d97634] px-2.5 py-1 font-mono-tab text-[9.5px] text-white">
                          MD
                        </span>
                        <span className="animate-slow-orbit-reverse absolute bottom-5 left-0 rounded-full bg-[#6f9141] px-2.5 py-1 font-mono-tab text-[9.5px] text-white">
                          TXT
                        </span>
                      </div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#13241a] text-[#f4f6df]">
                        <Sparkles className="h-4.5 w-4.5" />
                      </div>
                    </div>
                    <p className="mt-2 text-center text-[12px] text-[#526255]">
                      Unified local vector retrieval
                    </p>
                  </div>

                  {/* Card 3: Live Grounded Check */}
                  <div className="w-[260px] shrink-0 rounded-2xl bg-[#f1f5d6]/95 p-5 text-[#13241a] shadow-xl sm:w-[272px]">
                    <span className="font-mono-tab text-[10px] uppercase tracking-[0.12em] text-[#6f9141]">
                      Audit Pass
                    </span>
                    <p className="font-serif-ed mt-3 text-[20px] leading-[1.28]">
                      Every statement matches retrieved source passages.
                    </p>
                    <p className="mt-4 text-[12px] text-[#526255]">
                      Expand any citation number to inspect the original quote directly beside the
                      answer.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          05. ASYMMETRIC PRODUCT SHOWCASE (00:25 – 00:27)
          ================================================================ */}
      <section ref={showcaseView.ref} className="bg-[#f4f6df] px-5 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto grid max-w-[1160px] items-center gap-12 lg:grid-cols-[0.82fr_1.18fr]">
          <div>
            <BlurHeadline
              text="Find what your documents say with VOQRIEN."
              visible={showcaseView.visible}
              staggerMs={70}
              className="font-serif-ed text-[clamp(2.3rem,4.4vw,3.7rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[#13241a]"
            />
            <p className="mt-5 max-w-[42ch] text-[15px] leading-[1.68] text-[#526255]">
              Move smoothly from raw uploaded PDFs, Markdown specs, or plain text notes to clean,
              verifiable answers in one calm workspace.
            </p>
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="mt-8 inline-flex items-center gap-2 rounded-full border border-[#13241a]/25 bg-white/75 px-6 py-2.5 text-[13px] font-medium text-[#13241a] transition hover:border-[#13241a] hover:bg-[#13241a] hover:text-[#f4f6df]"
            >
              <span>Explore Workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            <div className="relative aspect-[16/11] overflow-hidden rounded-[26px] bg-[#e5ecd0]">
              <img
                src={SHOWCASE_THUMBS[activeThumb].img}
                alt={SHOWCASE_THUMBS[activeThumb].label}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-center transition-all duration-500"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#102016]/55 via-transparent to-transparent" />
              <div className="absolute right-5 bottom-5 left-5 flex flex-wrap items-center justify-between gap-3">
                <div className="rounded-xl bg-[#f4f6df]/92 px-4 py-2.5 text-[#13241a] shadow-lg backdrop-blur-md">
                  <span className="font-mono-tab text-[10px] uppercase tracking-[0.12em] text-[#6f9141]">
                    {SHOWCASE_THUMBS[activeThumb].num} · {SHOWCASE_THUMBS[activeThumb].label}
                  </span>
                  <p className="mt-0.5 max-w-[36ch] text-[12.5px] text-[#354638]">
                    {SHOWCASE_THUMBS[activeThumb].caption}
                  </p>
                </div>
              </div>
            </div>

            {/* 3 Interactive Thumbnail Selectors */}
            <div className="grid grid-cols-3 gap-3">
              {SHOWCASE_THUMBS.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveThumb(idx)}
                  className={`group overflow-hidden rounded-2xl border p-2 text-left transition ${
                    activeThumb === idx
                      ? 'border-[#13241a]/45 bg-white shadow-sm'
                      : 'border-[#13241a]/10 bg-[#eef2d9] hover:border-[#13241a]/25'
                  }`}
                >
                  <div className="aspect-[16/10] overflow-hidden rounded-xl bg-[#dde6c4]">
                    <img
                      src={item.img}
                      alt={item.label}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between px-1">
                    <span className="text-[12px] font-medium text-[#13241a]">{item.label}</span>
                    <span className="font-mono-tab text-[10px] text-[#6d7c6c]">{item.num}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          06. FULL-BLEED WILDFLOWER + FROSTED GLASS PANEL (00:28 – 00:32)
          ================================================================ */}
      <section
        ref={fieldCardView.ref}
        className="relative flex min-h-[540px] items-center justify-center overflow-hidden bg-[#f4f6df] px-5 py-24 sm:px-8"
      >
        <img
          src={amberFieldImg}
          alt="Contemporary vaulted private knowledge archive lined with ivory and sage cloth binders in warm amber sunset light"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#f4f6df]/40 via-transparent to-[#f4f6df]/35" />

        <div
          className="rise-reveal frost-panel-neutral relative z-10 grid w-full max-w-[1060px] items-center gap-8 rounded-[30px] p-7 text-[#f8f9ee] shadow-[0_32px_90px_-30px_rgba(20,30,18,0.45)] sm:p-11 lg:grid-cols-[1.1fr_0.9fr]"
          data-visible={fieldCardView.visible ? 'true' : 'false'}
        >
          <div>
            <span className="font-mono-tab text-[11px] uppercase tracking-[0.16em] text-[#eef2df]/80">
              {currentHighlight.tag}
            </span>
            <h3 className="font-serif-ed mt-3 text-[clamp(2rem,3.6vw,3.1rem)] font-normal leading-[1.08]">
              {currentHighlight.title}
            </h3>

            <div className="mt-7 flex flex-wrap items-center gap-5">
              <div className="font-serif-ed text-[clamp(2.8rem,5vw,4.2rem)] font-normal leading-none text-[#f8f9ee]">
                <CountUpValue
                  key={currentHighlight.num}
                  target={currentHighlight.metric}
                  decimals={currentHighlight.decimals}
                  suffix={currentHighlight.suffix}
                  visible={fieldCardView.visible}
                />
              </div>
              <p className="max-w-[28ch] text-[13px] leading-[1.55] text-[#f2f5e6]/88">
                {currentHighlight.copy}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-6 rounded-2xl bg-white/14 p-6 backdrop-blur-md">
            <div className="flex items-center gap-2">
              {DOC_HIGHLIGHTS.map((h, i) => (
                <button
                  key={h.num}
                  type="button"
                  onClick={() => setActiveHighlight(i)}
                  className={`font-mono-tab rounded-full px-3 py-1 text-[11px] transition ${
                    activeHighlight === i
                      ? 'bg-[#f8f9ee] font-semibold text-[#13241a]'
                      : 'bg-white/15 text-[#f8f9ee] hover:bg-white/25'
                  }`}
                >
                  {h.num}
                </button>
              ))}
            </div>
            <p className="text-[14px] leading-[1.65] text-[#f8f9ee]/92">{currentHighlight.sub}</p>
            <button
              type="button"
              onClick={onOpenBenchmarks}
              className="inline-flex w-fit items-center gap-2 rounded-full bg-[#f8f9ee] px-5 py-2 text-[12px] font-semibold text-[#13241a] transition hover:bg-[#e9f0d8]"
            >
              <span>Run live benchmarks</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* ================================================================
          07. INTERACTIVE CURVED SVG BEZIER RAIL STEPPER (00:33 – 00:37)
          ================================================================ */}
      <section
        id="workflow"
        ref={stepperView.ref}
        className="bg-[#f4f6df] px-5 py-24 sm:px-8 sm:py-32"
      >
        <div className="mx-auto grid max-w-[1160px] items-center gap-10 lg:grid-cols-[0.82fr_0.28fr_1fr]">
          {/* Left: 4 Clickable Capability Steps */}
          <div className="space-y-4">
            {STEPPER_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              const active = activeStep === idx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition ${
                    active ? 'bg-white/75 shadow-sm' : 'hover:bg-[#e8eed4]/65'
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                      active ? 'bg-[#13241a] text-[#f4f6df]' : 'bg-[#e3ebc9] text-[#455c42]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span
                    className={`text-[15.5px] font-medium transition ${
                      active ? 'text-[#13241a]' : 'text-[#6c7b6a]'
                    }`}
                  >
                    {item.title}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Center: Signature Curved SVG Bezier Rail + Gliding Dot */}
          <div className="hidden h-[380px] items-center justify-center lg:flex">
            <svg viewBox="0 0 100 100" className="h-full w-24 overflow-visible">
              <path
                d="M50,0 C50,24 22,28 22,50 C22,72 50,76 50,100"
                fill="none"
                stroke="#13241a"
                strokeOpacity="0.22"
                strokeWidth="1.2"
              />
              <path
                d="M50,0 L50,100"
                fill="none"
                stroke="#13241a"
                strokeOpacity="0.1"
                strokeWidth="1"
              />
              <circle
                cx={activeCurveX}
                cy={activeStepY}
                r="4.2"
                fill="#13241a"
                style={{ transition: 'cx 520ms cubic-bezier(0.22,1,0.36,1), cy 520ms cubic-bezier(0.22,1,0.36,1)' }}
              />
              <circle
                cx={activeCurveX}
                cy={activeStepY}
                r="8"
                fill="#8da95b"
                fillOpacity="0.24"
                style={{ transition: 'cx 520ms cubic-bezier(0.22,1,0.36,1), cy 520ms cubic-bezier(0.22,1,0.36,1)' }}
              />
            </svg>
          </div>

          {/* Right: Animated Capability Feature Card */}
          <div
            className="rise-reveal space-y-6"
            data-visible={stepperView.visible ? 'true' : 'false'}
          >
            <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#233c29] via-[#1b3021] to-[#3f5932] p-7 text-[#f4f6e8] shadow-[0_26px_64px_-24px_rgba(15,31,22,0.45)] sm:p-8">
              <span className="font-mono-tab text-[11px] uppercase tracking-[0.14em] text-[#c8db7a]">
                Stage 0{activeStep + 1} · {currentStep.title}
              </span>
              <ul className="mt-5 space-y-3 text-[13.5px] leading-[1.55] text-[#eef2df]">
                {currentStep.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#c8db7a]" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-serif-ed text-[28px] font-normal leading-[1.15] text-[#13241a]">
                {currentStep.title} designed for accuracy and calm reading.
              </h3>
              <button
                type="button"
                onClick={activeStep === 2 ? onOpenBenchmarks : onOpenWorkspace}
                className="mt-5 inline-flex items-center gap-3 rounded-full bg-[#e3ebc9] px-5 py-2.5 text-[13px] font-medium text-[#13241a] transition hover:bg-[#13241a] hover:text-[#f4f6df]"
              >
                <span>{currentStep.cta}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          08. COLOR-SHIFTING USE-CASE CAROUSEL (00:38 – 00:44)
          Alternating sage-moss <-> warm amber gradient cards
          ================================================================ */}
      <section
        ref={storyView.ref}
        className="bg-[#eaf0d9] px-5 py-24 sm:px-8 sm:py-32"
      >
        <div className="mx-auto max-w-[1160px]">
          <div className="mx-auto max-w-[520px] text-center">
            <BlurHeadline
              text="Clear answers. Real workflows."
              visible={storyView.visible}
              staggerMs={75}
              className="font-serif-ed text-[clamp(2.4rem,4.8vw,4rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[#13241a]"
            />
            <p className="mt-3 text-[14.5px] text-[#526255]">
              See how teams apply grounded document retrieval across everyday research.
            </p>
          </div>

          <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-[1.3fr_0.7fr]">
            <div
              className={`flex flex-col justify-between rounded-[28px] p-8 text-[#f8f9ee] shadow-xl transition-colors duration-700 sm:p-12 ${
                currentStory.tone === 'amber'
                  ? 'bg-gradient-to-br from-[#c97434] via-[#d9914c] to-[#f0cb8c]'
                  : 'bg-gradient-to-br from-[#7e9e56] via-[#9ab66c] to-[#cbdba0]'
              }`}
            >
              <span className="font-serif-ed text-[56px] leading-none text-white/55">
                &ldquo;
              </span>
              <p className="font-serif-ed mt-2 max-w-[34ch] text-[clamp(1.5rem,2.7vw,2.15rem)] font-normal leading-[1.3] text-[#112016] lg:text-[#f8f9ee] lg:drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]">
                {currentStory.quote}
              </p>
              <div className="font-mono-tab mt-8 text-[12px] uppercase tracking-[0.14em] text-[#f8f9ee]/95">
                {currentStory.num} · {currentStory.label}
              </div>
            </div>

            <div className="aspect-[4/3] overflow-hidden rounded-[28px] bg-[#dbe4c6] lg:aspect-auto">
              <img
                src={currentStory.image}
                alt={currentStory.label}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-center transition-all duration-700"
              />
            </div>
          </div>

          {/* Bottom Carousel Controls (01 02 03 04 + Prev / Next) */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {USE_CASE_SLIDES.map((s, idx) => (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => setActiveStory(idx)}
                  className={`font-mono-tab flex h-9 w-9 items-center justify-center rounded-full text-[11.5px] transition ${
                    activeStory === idx
                      ? 'bg-[#13241a] font-semibold text-[#f4f6df]'
                      : 'border border-[#13241a]/20 text-[#526255] hover:border-[#13241a]/50'
                  }`}
                >
                  {s.num}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setActiveStory((i) => (i - 1 + USE_CASE_SLIDES.length) % USE_CASE_SLIDES.length)
                }
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#13241a]/20 bg-white/75 text-[#13241a] transition hover:bg-[#13241a] hover:text-[#f4f6df]"
                aria-label="Previous workflow"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveStory((i) => (i + 1) % USE_CASE_SLIDES.length)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#13241a]/20 bg-white/75 text-[#13241a] transition hover:bg-[#13241a] hover:text-[#f4f6df]"
                aria-label="Next workflow"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          09. MOBILE RESPONSIVE PREVIEW (00:45 – 00:48)
          ================================================================ */}
      <section
        ref={mobileView.ref}
        className="overflow-hidden bg-[#ebf0d9] px-5 pt-24 pb-0 text-center sm:px-8 sm:pt-32"
      >
        <div className="mx-auto max-w-[620px]">
          <BlurHeadline
            text="Not only on big screens."
            visible={mobileView.visible}
            staggerMs={75}
            className="font-serif-ed text-[clamp(2.4rem,5vw,4rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[#13241a]"
          />
          <p className="mt-4 text-[14.5px] leading-[1.65] text-[#526255]">
            A calm, responsive document studio crafted for desktop depth and mobile clarity.
          </p>
          <button
            type="button"
            onClick={onOpenWorkspace}
            className="mt-7 inline-flex items-center gap-2 rounded-full border border-[#13241a]/25 bg-white/80 px-6 py-2.5 text-[13px] font-medium text-[#13241a] transition hover:bg-[#13241a] hover:text-[#f4f6df]"
          >
            <span>Open Workspace</span>
          </button>
        </div>

        {/* Rising Dark-Bezel Mobile Mockup */}
        <div
          className="rise-reveal mx-auto mt-14 w-full max-w-[300px] rounded-t-[42px] border-[10px] border-b-0 border-[#13241a] bg-[#0f1f16] p-2 shadow-[0_-20px_70px_-20px_rgba(15,31,22,0.3)]"
          data-visible={mobileView.visible ? 'true' : 'false'}
          style={{ transitionDelay: '220ms' }}
        >
          <div className="mx-auto mb-3 mt-1.5 h-4 w-20 rounded-full bg-[#1d2e23]" />
          <div className="sage-hero-canvas overflow-hidden rounded-t-[28px] px-5 pt-6 pb-8 text-left text-[#f8f9ee]">
            <div className="flex items-center justify-between text-[11px]">
              <VoqrienLogo tone="light" size="sm" />
              <span className="font-mono-tab opacity-80">03</span>
            </div>
            <p className="font-serif-ed mt-6 text-[26px] leading-[1.05]">
              Your documents, finally clear.
            </p>
            <div className="mt-6 space-y-2.5">
              {[
                ['Ingestion', 'Ready'],
                ['Recall@3', '100%'],
                ['Grounded', 'Audit'],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="flex items-center justify-between rounded-xl bg-white/88 px-3.5 py-2.5 text-[12px] text-[#13241a]"
                >
                  <span className="font-medium">{label}</span>
                  <span className="font-mono-tab rounded-full bg-[#d8e3b9] px-2 py-0.5 text-[10px] text-[#13241a]">
                    {val}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          10. INVERSE AMBER-TO-FOREST CLOSING HORIZON + WATERMARK FOOTER
          (00:49 – 00:56)
          ================================================================ */}
      <section
        ref={closingView.ref}
        className="horizon-cream-to-dark relative px-5 pt-44 pb-24 text-center sm:px-8 sm:pt-56 sm:pb-28"
      >
        <div className="mx-auto max-w-[740px]">
          <BlurHeadline
            text="Experience grounded answers with VOQRIEN."
            visible={closingView.visible}
            staggerMs={75}
            className="font-serif-ed text-[clamp(2.5rem,5.4vw,4.4rem)] font-normal leading-[1.05] tracking-[-0.025em] text-[#f8f9ee]"
          />
          <p className="mx-auto mt-4 max-w-[46ch] text-[14.5px] leading-[1.65] text-[#dce3d4]/85">
            Upload your documents directly in memory and inspect cited, audited answers instantly.
          </p>

          <form
            onSubmit={handleClosingSubmit}
            className="frost-dark mx-auto mt-9 flex w-full max-w-[500px] items-center gap-2 rounded-full p-1.5 pl-5"
          >
            <input
              type="text"
              value={closingQuery}
              onChange={(e) => setClosingQuery(e.target.value)}
              placeholder="Ask anything about your files..."
              className="w-full bg-transparent text-[13.5px] text-[#f8f9ee] placeholder:text-[#f4f6e8]/65 focus:outline-none"
              aria-label="Ask anything about your files"
            />
            <button
              type="submit"
              className="shrink-0 whitespace-nowrap rounded-full bg-[#fafbef] px-5 py-2.5 text-[12.5px] font-semibold text-[#13241a] transition hover:bg-[#e9f0d8]"
            >
              Open Studio
            </button>
          </form>
        </div>
      </section>

      {/* Deep Forest Editorial Footer with Oversized Watermark Wordmark */}
      <footer className="relative overflow-hidden bg-[#0f1f16] px-6 pt-16 pb-8 text-[#c7d3c2] sm:px-10">
        <div className="mx-auto grid max-w-[1200px] gap-10 pb-16 sm:grid-cols-[1.4fr_0.8fr_0.8fr]">
          <div>
            <p className="font-serif-ed max-w-[34ch] text-[22px] font-normal leading-[1.35] text-[#f4f6e8]">
              Calm, accountable intelligence for the documents you return to every day.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="rounded-full border border-white/20 px-4 py-1.5 text-[12px] text-[#f4f6e8] transition hover:bg-white/10"
              >
                Open Workspace
              </button>
              <button
                type="button"
                onClick={onOpenBenchmarks}
                className="rounded-full border border-white/20 px-4 py-1.5 text-[12px] text-[#f4f6e8] transition hover:bg-white/10"
              >
                Run Benchmarks
              </button>
            </div>
          </div>

          <div>
            <h4 className="font-mono-tab text-[11px] uppercase tracking-[0.14em] text-[#8da95b]">
              Explore
            </h4>
            <ul className="mt-4 space-y-2.5 text-[13.5px]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateSection('toolkit')}
                  className="hover:text-[#f4f6e8]"
                >
                  Metrics &amp; Charts
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateSection('workflow')}
                  className="hover:text-[#f4f6e8]"
                >
                  How It Works
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenWorkspace} className="hover:text-[#f4f6e8]">
                  Workspace
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenBenchmarks} className="hover:text-[#f4f6e8]">
                  Benchmarks
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="font-mono-tab text-[11px] uppercase tracking-[0.14em] text-[#8da95b]">
              Capabilities
            </h4>
            <ul className="mt-4 space-y-2.5 text-[13.5px] text-[#c7d3c2]/85">
              <li>PDF, TXT &amp; Markdown</li>
              <li>Hybrid Reranking</li>
              <li>Groundedness Audit</li>
              <li>In-Memory Privacy</li>
            </ul>
          </div>
        </div>

        {/* Monumental subtle watermark wordmark (matches frame 00:55–00:56) */}
        <div className="mx-auto max-w-[1380px] select-none overflow-hidden border-t border-white/10 pt-8">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
            <div className="flex items-center gap-4 sm:gap-6">
              <VoqrienMark tone="light" size={62} className="hidden opacity-45 sm:block" />
              <span className="font-serif-ed text-[clamp(3.1rem,9.5vw,8.2rem)] font-normal uppercase leading-[0.84] tracking-[0.06em] text-[#1d3425]">
                VOQRIEN
              </span>
            </div>
            <span className="font-mono-tab text-[11px] text-[#6d8571]">
              Grounded Document Intelligence
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
