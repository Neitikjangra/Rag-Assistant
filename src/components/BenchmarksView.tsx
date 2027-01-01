import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MinusCircle,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { runBackendEvaluation, runCoreEvaluation } from '../api';
import type {
  BackendBenchmarkResult,
  CoreEvaluationReport,
  SupportedBackendId,
} from '../types';
import { BlurHeadline, CountUpValue } from './MotionPrimitives';

const BACKEND_IDS: SupportedBackendId[] = ['extractive', 'gemini', 'groq'];

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export default function BenchmarksView() {
  const [coreReport, setCoreReport] = useState<CoreEvaluationReport | null>(null);
  const [backendResults, setBackendResults] = useState<
    Partial<Record<SupportedBackendId, BackendBenchmarkResult>>
  >({});
  const [backendLoading, setBackendLoading] = useState<
    Partial<Record<SupportedBackendId, boolean>>
  >({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'exact' | 'numeric' | 'paraphrase'>('all');
  const [querySearch, setQuerySearch] = useState('');
  const [testFilter, setTestFilter] = useState<'all' | 'passed' | 'failed'>('all');

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setBackendResults({});
    setBackendLoading({ extractive: true, gemini: true, groq: true });

    try {
      const core = await runCoreEvaluation();
      setCoreReport(core);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBackendLoading({});
      setRunning(false);
      return;
    }

    await Promise.all(
      BACKEND_IDS.map(async (id) => {
        try {
          const result = await runBackendEvaluation(id);
          setBackendResults((prev) => ({ ...prev, [id]: result }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setBackendResults((prev) => ({
            ...prev,
            [id]: {
              backend_id: id,
              model_name: id,
              configured: true,
              status: 'error',
              avg_latency_ms: null,
              min_latency_ms: null,
              max_latency_ms: null,
              avg_groundedness: null,
              grounded_rate: null,
              error: msg,
              samples: [],
            },
          }));
        } finally {
          setBackendLoading((prev) => ({ ...prev, [id]: false }));
        }
      }),
    );

    setRunning(false);
  };

  const filteredQueries = useMemo(() => {
    if (!coreReport) return [];
    const q = querySearch.trim().toLowerCase();
    return coreReport.retrieval.per_query.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (
        q &&
        !item.question.toLowerCase().includes(q) &&
        !item.expected_filename.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [coreReport, categoryFilter, querySearch]);

  const filteredTests = useMemo(() => {
    if (!coreReport) return [];
    return coreReport.tests.results.filter((t) => {
      if (testFilter === 'passed') return t.passed;
      if (testFilter === 'failed') return !t.passed;
      return true;
    });
  }, [coreReport, testFilter]);

  // SVG Recall@1/@2/@3 coordinates (viewBox 0 0 640 210)
  const recallCurve = useMemo(() => {
    if (!coreReport) return null;
    const xs = [60, 320, 580];
    const yFor = (val: number) => Math.round(180 - Math.min(1, Math.max(0, val)) * 145);
    const reranked = [
      { x: xs[0], y: yFor(coreReport.retrieval.reranked_recall_at_1), v: coreReport.retrieval.reranked_recall_at_1, label: 'Recall@1' },
      { x: xs[1], y: yFor(coreReport.retrieval.reranked_recall_at_2), v: coreReport.retrieval.reranked_recall_at_2, label: 'Recall@2' },
      { x: xs[2], y: yFor(coreReport.retrieval.reranked_recall_at_3), v: coreReport.retrieval.reranked_recall_at_3, label: 'Recall@3' },
    ];
    const baseline = [
      { x: xs[0], y: yFor(coreReport.retrieval.raw_recall_at_1), v: coreReport.retrieval.raw_recall_at_1 },
      { x: xs[1], y: yFor(coreReport.retrieval.raw_recall_at_2), v: coreReport.retrieval.raw_recall_at_2 },
      { x: xs[2], y: yFor(coreReport.retrieval.raw_recall_at_3), v: coreReport.retrieval.raw_recall_at_3 },
    ];
    const linePath = (pts: { x: number; y: number }[]) =>
      `M ${pts[0].x} ${pts[0].y} C ${(pts[0].x + pts[1].x) / 2} ${pts[0].y}, ${(pts[0].x + pts[1].x) / 2} ${pts[1].y}, ${pts[1].x} ${pts[1].y} C ${(pts[1].x + pts[2].x) / 2} ${pts[1].y}, ${(pts[1].x + pts[2].x) / 2} ${pts[2].y}, ${pts[2].x} ${pts[2].y}`;
    const areaPath = (pts: { x: number; y: number }[]) =>
      `${linePath(pts)} L ${pts[2].x} 185 L ${pts[0].x} 185 Z`;
    return {
      reranked,
      baseline,
      rerankedLine: linePath(reranked),
      rerankedArea: areaPath(reranked),
      baselineLine: linePath(baseline),
    };
  }, [coreReport]);

  return (
    <div className="min-h-screen bg-[#f4f6df] text-[#13241a]">
      {/* Deep Forest Hero Band with Amber-to-Cream Horizon */}
      <section className="relative overflow-hidden bg-[#0f1f16] pt-[112px] pb-20 text-[#f4f6e8]">
        <div
          aria-hidden="true"
          className="sage-breathe-orb pointer-events-none absolute -top-24 left-1/4 h-[420px] w-[520px] rounded-full opacity-45 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(200,219,122,0.65) 0%, rgba(141,169,91,0.22) 55%, transparent 78%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-[10%] h-[320px] w-[420px] rounded-full opacity-45 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(217,118,52,0.65) 0%, rgba(232,154,84,0.18) 55%, transparent 80%)',
          }}
        />

        <div className="relative mx-auto flex max-w-[1380px] flex-col justify-between gap-8 px-5 sm:px-8 lg:flex-row lg:items-end">
          <div className="max-w-[66ch]">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-[11.5px] font-medium text-[#e4f0b8] backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Live Evaluation Harness</span>
            </div>
            <BlurHeadline
              as="h1"
              visible={true}
              text="Retrieval & Groundedness Report"
              className="font-serif-ed mt-5 text-[clamp(2.5rem,5vw,4.35rem)] font-normal leading-[1.03] tracking-[-0.025em] text-[#f8f9ee]"
            />
            <p className="mt-4 text-[15px] leading-[1.7] text-[#f4f6e8]/76">
              Runs inside an isolated temporary index over the bundled reference files (
              <span className="font-mono-tab text-[13px] text-[#e3efb6]">benefits.txt</span>,{' '}
              <span className="font-mono-tab text-[13px] text-[#e3efb6]">policies.md</span>,{' '}
              <span className="font-mono-tab text-[13px] text-[#e3efb6]">onboarding.pdf</span>)
              without touching your uploaded archive.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running}
            className="inline-flex shrink-0 items-center gap-2.5 self-start whitespace-nowrap rounded-full bg-[#f4f6df] px-7 py-3.5 text-[13px] font-semibold text-[#13241a] shadow-[0_16px_36px_-14px_rgba(0,0,0,0.45)] transition hover:bg-[#dfe9be] disabled:opacity-65 lg:self-end"
          >
            {running ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Evaluating...</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                <span>{coreReport ? 'Re-run Suite' : 'Run Evaluation'}</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Luminous Warm Cream Results Canvas */}
      <div className="mx-auto max-w-[1380px] px-5 pt-10 pb-24 sm:px-8">
        {error && (
          <div className="mb-8 rounded-[22px] border border-[#b84a3c]/30 bg-[#f6deda] px-5 py-4 text-[13.5px] text-[#7a2c22]">
            {error}
          </div>
        )}

        {/* Loading Skeleton State */}
        {running && !coreReport && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="rounded-[24px] border border-[#13241a]/8 bg-[#fafbef] p-5">
                  <div className="skeleton-cream h-3 w-16 rounded-full" />
                  <div className="skeleton-cream mt-4 h-8 w-24 rounded-full" />
                  <div className="skeleton-cream mt-3 h-2.5 w-20 rounded-full" />
                </div>
              ))}
            </div>
            <div className="skeleton-cream h-64 w-full rounded-[28px]" />
          </div>
        )}

        {/* Empty State */}
        {!coreReport && !running && (
          <div className="rounded-[30px] border border-dashed border-[#8da95b]/55 bg-[#fafbef] px-6 py-20 text-center shadow-[0_20px_48px_-34px_rgba(19,36,26,0.3)]">
            <p className="font-serif-ed text-[32px] font-normal text-[#13241a]">
              Ready to run the live evaluation harness.
            </p>
            <p className="mx-auto mt-3 max-w-[48ch] text-[14.5px] leading-[1.68] text-[#526255]">
              Measure Recall@1/@2/@3, MRR, retrieval latency, supported answer engine response
              times, and the 12-test pipeline verification suite.
            </p>
            <button
              type="button"
              onClick={() => void handleRun()}
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#13241a] px-6 py-3 text-[13px] font-semibold text-[#f4f6df] transition hover:bg-[#23402c]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Run Evaluation</span>
            </button>
          </div>
        )}

        {coreReport && (
          <div className="space-y-12">
            {/* Animated KPI Cards */}
            <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {[
                {
                  label: 'Recall@1',
                  num: coreReport.retrieval.reranked_recall_at_1 * 100,
                  decimals: 1,
                  suffix: '%',
                  sub: `raw ${pct(coreReport.retrieval.raw_recall_at_1)}`,
                  bar: coreReport.retrieval.reranked_recall_at_1 * 100,
                  accent: 'bg-[#d97634]',
                },
                {
                  label: 'Recall@2',
                  num: coreReport.retrieval.reranked_recall_at_2 * 100,
                  decimals: 1,
                  suffix: '%',
                  sub: `raw ${pct(coreReport.retrieval.raw_recall_at_2)}`,
                  bar: coreReport.retrieval.reranked_recall_at_2 * 100,
                  accent: 'bg-[#d97634]',
                },
                {
                  label: 'Recall@3',
                  num: coreReport.retrieval.reranked_recall_at_3 * 100,
                  decimals: 1,
                  suffix: '%',
                  sub: `raw ${pct(coreReport.retrieval.raw_recall_at_3)}`,
                  bar: coreReport.retrieval.reranked_recall_at_3 * 100,
                  accent: 'bg-[#4f7f48]',
                },
                {
                  label: 'MRR',
                  num: coreReport.retrieval.reranked_mrr,
                  decimals: 3,
                  suffix: '',
                  sub: `raw ${coreReport.retrieval.raw_mrr.toFixed(3)}`,
                  bar: coreReport.retrieval.reranked_mrr * 100,
                  accent: 'bg-[#4f7f48]',
                },
                {
                  label: 'Avg Retrieval',
                  num: coreReport.retrieval.avg_retrieval_latency_ms,
                  decimals: 2,
                  suffix: ' ms',
                  sub: 'query → rerank',
                  bar: 92,
                  accent: 'bg-[#8da95b]',
                },
                {
                  label: 'P95 Retrieval',
                  num: coreReport.retrieval.p95_retrieval_latency_ms,
                  decimals: 2,
                  suffix: ' ms',
                  sub: `${coreReport.tests.passed}/${coreReport.tests.total} tests pass`,
                  bar: 86,
                  accent: 'bg-[#8da95b]',
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-[24px] border border-[#13241a]/10 bg-[#fafbef] p-5 shadow-[0_14px_34px_-24px_rgba(19,36,26,0.3)]"
                >
                  <div className="font-mono-tab text-[10.5px] uppercase tracking-[0.12em] text-[#526255]">
                    {m.label}
                  </div>
                  <div className="font-serif-ed mt-2.5 text-[30px] font-normal leading-none tracking-[-0.02em] text-[#13241a]">
                    <CountUpValue
                      target={m.num}
                      decimals={m.decimals}
                      suffix={m.suffix}
                      visible={true}
                    />
                  </div>
                  <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e6ecd4]">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${m.accent}`}
                      style={{ width: `${Math.min(100, Math.max(8, m.bar))}%` }}
                    />
                  </div>
                  <div className="font-mono-tab mt-2 text-[11px] text-[#526255]">{m.sub}</div>
                </div>
              ))}
            </section>

            {/* Drawn SVG Recall Comparison Curve Card */}
            {recallCurve && (
              <section className="rounded-[28px] border border-[#13241a]/10 bg-[#fafbef] p-6 shadow-[0_18px_46px_-28px_rgba(19,36,26,0.32)] sm:p-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-serif-ed text-[30px] font-normal leading-tight text-[#13241a]">
                      Reranked vs. Baseline Recall
                    </h2>
                    <p className="mt-1 text-[13.5px] text-[#526255]">
                      Measured across {coreReport.retrieval.num_queries} evaluation queries over{' '}
                      {coreReport.retrieval.num_documents} documents ({coreReport.retrieval.num_chunks}{' '}
                      chunks).
                    </p>
                  </div>
                  <div className="flex items-center gap-5 text-[12px] font-medium text-[#3c4f41]">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#d97634]" />
                      Reranked
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#8da95b]" />
                      Baseline
                    </span>
                  </div>
                </div>

                <div className="chart-draw mt-6 overflow-hidden" data-visible="true">
                  <svg viewBox="0 0 640 218" className="h-[210px] w-full">
                    <defs>
                      <linearGradient id="benchAmberFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#d97634" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#d97634" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    {[35, 83, 132, 180].map((y, idx) => (
                      <line
                        key={y}
                        x1="40"
                        x2="600"
                        y1={y}
                        y2={y}
                        stroke={idx === 3 ? 'rgba(19,36,26,0.16)' : 'rgba(19,36,26,0.07)'}
                        strokeDasharray={idx === 3 ? undefined : '4 4'}
                      />
                    ))}
                    <path d={recallCurve.rerankedArea} fill="url(#benchAmberFill)" />
                    <path
                      d={recallCurve.baselineLine}
                      fill="none"
                      stroke="#8da95b"
                      strokeWidth="2.5"
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                    />
                    <path
                      d={recallCurve.rerankedLine}
                      fill="none"
                      stroke="#d97634"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                    {recallCurve.baseline.map((p, i) => (
                      <circle key={`b-${i}`} cx={p.x} cy={p.y} r="4.5" fill="#fafbef" stroke="#8da95b" strokeWidth="2.5" />
                    ))}
                    {recallCurve.reranked.map((p, i) => (
                      <g key={`r-${i}`}>
                        <circle cx={p.x} cy={p.y} r="5.5" fill="#d97634" stroke="#fafbef" strokeWidth="2" />
                        <text
                          x={p.x}
                          y={Math.max(20, p.y - 12)}
                          textAnchor="middle"
                          className="fill-[#13241a] text-[12px] font-semibold"
                        >
                          {pct(p.v)}
                        </text>
                        <text
                          x={p.x}
                          y={204}
                          textAnchor="middle"
                          className="fill-[#526255] text-[11.5px]"
                        >
                          {p.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </section>
            )}

            {/* Engine Comparison Cards */}
            <section className="space-y-5">
              <h2 className="font-serif-ed text-[32px] font-normal leading-none text-[#13241a]">
                Engine Comparison
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                {BACKEND_IDS.map((id) => {
                  const b = backendResults[id];
                  const loading = Boolean(backendLoading[id]);
                  return (
                    <div
                      key={id}
                      className="rounded-[26px] border border-[#13241a]/10 bg-[#fafbef] p-6 shadow-[0_14px_34px_-26px_rgba(19,36,26,0.3)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono-tab inline-block rounded-full bg-[#e6edd1] px-2.5 py-0.5 text-[10.5px] uppercase tracking-[0.1em] text-[#2c4a32]">
                            {id}
                          </span>
                          <div className="mt-2 break-all text-[15.5px] font-semibold text-[#13241a]">
                            {b?.model_name || (loading ? 'Probing...' : id)}
                          </div>
                        </div>
                        {loading ? (
                          <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#d97634]" />
                        ) : b?.status === 'passed' ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#4f7f48]" />
                        ) : b?.status === 'error' ? (
                          <XCircle className="h-5 w-5 shrink-0 text-[#b84a3c]" />
                        ) : (
                          <MinusCircle className="h-5 w-5 shrink-0 text-[#6e7e71]" />
                        )}
                      </div>

                      {loading && (
                        <div className="mt-6 space-y-2.5">
                          <div className="skeleton-cream h-3 w-full rounded-full" />
                          <div className="skeleton-cream h-3 w-2/3 rounded-full" />
                        </div>
                      )}

                      {b && !loading && (
                        <div className="font-mono-tab mt-5 space-y-2.5 border-t border-[#13241a]/8 pt-4 text-[12px]">
                          <div className="flex justify-between">
                            <span className="text-[#526255]">Status</span>
                            <span
                              className={
                                b.status === 'passed'
                                  ? 'font-semibold text-[#2f6338]'
                                  : b.status === 'error'
                                    ? 'font-semibold text-[#9e3f33]'
                                    : 'text-[#526255]'
                              }
                            >
                              {b.status.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="flex justify-between text-[#13241a]">
                            <span className="text-[#526255]">Avg latency</span>
                            <span>
                              {b.avg_latency_ms !== null ? `${b.avg_latency_ms} ms` : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between text-[#13241a]">
                            <span className="text-[#526255]">Range</span>
                            <span>
                              {b.min_latency_ms !== null && b.max_latency_ms !== null
                                ? `${b.min_latency_ms}–${b.max_latency_ms} ms`
                                : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between text-[#13241a]">
                            <span className="text-[#526255]">Groundedness</span>
                            <span>
                              {b.avg_groundedness !== null ? pct(b.avg_groundedness) : '—'}
                            </span>
                          </div>
                          {b.error && (
                            <div className="mt-3 break-words rounded-[14px] border border-[#b84a3c]/30 bg-[#f6deda] p-3 font-sans-ui text-[11.5px] text-[#7a2c22]">
                              {b.error}
                            </div>
                          )}
                          {b.status === 'not_configured' && (
                            <p className="pt-1 font-sans-ui text-[12px] text-[#526255]">
                              API key not configured in server environment.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Per-Query Retrieval Breakdown Table */}
            <section className="rounded-[28px] border border-[#13241a]/10 bg-[#fafbef] p-6 shadow-[0_18px_46px_-28px_rgba(19,36,26,0.3)] sm:p-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <h2 className="font-serif-ed text-[30px] font-normal leading-none text-[#13241a]">
                    Retrieval Breakdown
                  </h2>
                  <p className="font-mono-tab mt-2 text-[11.5px] text-[#526255]">
                    {coreReport.retrieval.num_queries} queries ·{' '}
                    {coreReport.retrieval.num_documents} docs ·{' '}
                    {coreReport.retrieval.num_chunks} chunks
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex rounded-full bg-[#e9eed4] p-1">
                    {(['all', 'exact', 'numeric', 'paraphrase'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`rounded-full px-3 py-1 text-[11.5px] font-medium capitalize transition ${
                          categoryFilter === cat
                            ? 'bg-[#13241a] text-[#f4f6df]'
                            : 'text-[#425547] hover:text-[#13241a]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 rounded-full border border-[#13241a]/12 bg-[#f4f6df] px-3.5 py-1.5">
                    <Search className="h-3.5 w-3.5 text-[#526255]" />
                    <input
                      type="text"
                      value={querySearch}
                      onChange={(e) => setQuerySearch(e.target.value)}
                      placeholder="Filter queries..."
                      className="w-36 bg-transparent text-[12.5px] text-[#13241a] placeholder:text-[#6e7e71] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-[13.5px]">
                  <thead className="font-mono-tab border-b border-[#13241a]/10 text-[10.5px] uppercase tracking-[0.1em] text-[#526255]">
                    <tr>
                      <th className="py-3 pr-4">Query</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Expected</th>
                      <th className="px-4 py-3">Raw</th>
                      <th className="px-4 py-3">Reranked</th>
                      <th className="py-3 pl-4 text-right">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#13241a]/6">
                    {filteredQueries.map((q) => (
                      <tr key={q.id} className="transition hover:bg-[#eef3dc]/70">
                        <td className="py-3.5 pr-4 font-medium text-[#13241a]">{q.question}</td>
                        <td className="px-4 py-3.5">
                          <span className="rounded-full bg-[#e6edd1] px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#2c4a32]">
                            {q.category}
                          </span>
                        </td>
                        <td className="font-mono-tab px-4 py-3.5 text-[12px] text-[#3c4f41]">
                          {q.expected_filename}
                        </td>
                        <td className="font-mono-tab px-4 py-3.5 text-[12px] text-[#526255]">
                          {q.raw_rank ? `#${q.raw_rank}` : 'miss'}
                        </td>
                        <td className="font-mono-tab px-4 py-3.5 text-[12px] font-semibold">
                          <span
                            className={
                              q.reranked_rank === 1
                                ? 'text-[#2f6338]'
                                : q.reranked_rank
                                  ? 'text-[#b85a1c]'
                                  : 'text-[#9e3f33]'
                            }
                          >
                            {q.reranked_rank ? `#${q.reranked_rank}` : 'miss'}
                          </span>
                        </td>
                        <td className="font-mono-tab py-3.5 pl-4 text-right text-[12px] text-[#526255]">
                          {q.retrieval_latency_ms} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Unit & Pipeline Test Suite */}
            <section className="rounded-[28px] border border-[#13241a]/10 bg-[#fafbef] p-6 shadow-[0_18px_46px_-28px_rgba(19,36,26,0.3)] sm:p-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-serif-ed text-[30px] font-normal leading-none text-[#13241a]">
                    Test Suite Results
                  </h2>
                  <p className="font-mono-tab mt-2 text-[12px] font-medium text-[#2f6338]">
                    {coreReport.tests.passed} / {coreReport.tests.total} passed ·{' '}
                    {coreReport.tests.duration_ms} ms total
                  </p>
                </div>

                <div className="flex rounded-full bg-[#e9eed4] p-1">
                  {(['all', 'passed', 'failed'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTestFilter(f)}
                      className={`rounded-full px-3 py-1 text-[11.5px] font-medium capitalize transition ${
                        testFilter === f
                          ? 'bg-[#13241a] text-[#f4f6df]'
                          : 'text-[#425547] hover:text-[#13241a]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left text-[13.5px]">
                  <thead className="font-mono-tab border-b border-[#13241a]/10 text-[10.5px] uppercase tracking-[0.1em] text-[#526255]">
                    <tr>
                      <th className="py-3 pr-4">Status</th>
                      <th className="px-4 py-3">Suite</th>
                      <th className="px-4 py-3">Test</th>
                      <th className="py-3 pl-4 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#13241a]/6">
                    {filteredTests.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[13px] text-[#526255]">
                          No tests match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredTests.map((t, idx) => (
                        <tr
                          key={`${t.suite}-${t.name}-${idx}`}
                          className="transition hover:bg-[#eef3dc]/70"
                        >
                          <td className="font-mono-tab py-3 pr-4 text-[11px] font-semibold">
                            <span
                              className={`rounded-full px-2.5 py-0.5 ${
                                t.passed
                                  ? 'bg-[#dce8ca] text-[#224729]'
                                  : 'bg-[#f5dbd7] text-[#8c3227]'
                              }`}
                            >
                              {t.passed ? 'PASS' : 'FAIL'}
                            </span>
                          </td>
                          <td className="font-mono-tab px-4 py-3 text-[12px] text-[#526255]">
                            {t.suite}
                          </td>
                          <td className="px-4 py-3 text-[#13241a]">
                            {t.name}
                            {t.error && (
                              <div className="mt-1 text-[11.5px] text-[#9e3f33]">{t.error}</div>
                            )}
                          </td>
                          <td className="font-mono-tab py-3 pl-4 text-right text-[12px] text-[#526255]">
                            {t.duration_ms} ms
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
