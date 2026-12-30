import { useState } from 'react';
import { CheckCircle2, MinusCircle, Play, RefreshCw, XCircle } from 'lucide-react';
import { runBackendEvaluation, runCoreEvaluation } from '../api';
import type {
  BackendBenchmarkResult,
  CoreEvaluationReport,
  SupportedBackendId,
} from '../types';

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

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setBackendResults({});
    setBackendLoading({ extractive: true, gemini: true, groq: true });

    try {
      // Phase 1: Fast local retrieval Recall@K + unit tests (<100ms)
      const core = await runCoreEvaluation();
      setCoreReport(core);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBackendLoading({});
      setRunning(false);
      return;
    }

    // Phase 2: Probe each LLM backend independently so one slow/failing API
    // never blocks or triggers a serverless function timeout.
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

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#dfe5df] bg-[#fffdf8] p-5 shadow-[0_8px_25px_rgba(29,53,51,0.035)]">
        <div>
          <div className="font-mono-dm text-[11px] uppercase tracking-[0.08em] text-[#126b68]">
            Evaluation Harness
          </div>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[#17232b]">
            Recall@K, Latency &amp; Backend Tests
          </h2>
          <p className="mt-1 text-sm text-[#64747a]">
            Runs in an isolated temporary index over the bundled sample documents (
            <code className="font-mono-dm text-xs">benefits.txt</code>,{' '}
            <code className="font-mono-dm text-xs">policies.md</code>,{' '}
            <code className="font-mono-dm text-xs">onboarding.pdf</code>) without affecting your
            live uploaded documents. Each backend is tested separately to avoid serverless timeouts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={running}
          className="inline-flex items-center gap-2 rounded-lg bg-[#173b3b] px-4 py-2.5 text-sm font-bold text-[#edf5ef] transition hover:bg-[#126b68] disabled:opacity-60"
        >
          {running ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              Running evaluation...
            </>
          ) : (
            <>
              <Play className="h-4 w-4" />
              {coreReport ? 'Re-run evaluation' : 'Run evaluation'}
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {!coreReport && !running && (
        <div className="rounded-[14px] border border-dashed border-[#dfe5df] bg-[#fffdf8]/70 p-10 text-center text-sm text-[#64747a]">
          Click <strong>Run evaluation</strong> to measure live Retrieval Recall@1/@2/@3, MRR,
          retrieval and backend response latency, and the core unit test suite across all supported
          backends.
        </div>
      )}

      {coreReport && (
        <>
          {/* Retrieval Recall@K Summary */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-extrabold tracking-tight text-[#17232b]">
                Retrieval Recall@K &amp; Latency
              </h3>
              <span className="font-mono-dm text-[11px] text-[#64747a]">
                {coreReport.retrieval.num_queries} queries · {coreReport.retrieval.num_documents}{' '}
                docs · {coreReport.retrieval.num_chunks} chunks · {coreReport.embedding_backend} +{' '}
                {coreReport.reranker_backend}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                [
                  'Recall@1 (Reranked)',
                  pct(coreReport.retrieval.reranked_recall_at_1),
                  `raw ${pct(coreReport.retrieval.raw_recall_at_1)}`,
                ],
                [
                  'Recall@2 (Reranked)',
                  pct(coreReport.retrieval.reranked_recall_at_2),
                  `raw ${pct(coreReport.retrieval.raw_recall_at_2)}`,
                ],
                [
                  'Recall@3 (Reranked)',
                  pct(coreReport.retrieval.reranked_recall_at_3),
                  `raw ${pct(coreReport.retrieval.raw_recall_at_3)}`,
                ],
                [
                  'MRR (Reranked)',
                  coreReport.retrieval.reranked_mrr.toFixed(3),
                  `raw ${coreReport.retrieval.raw_mrr.toFixed(3)}`,
                ],
                [
                  'Avg Retrieval',
                  `${coreReport.retrieval.avg_retrieval_latency_ms} ms`,
                  'query -> rerank',
                ],
                [
                  'P95 Retrieval',
                  `${coreReport.retrieval.p95_retrieval_latency_ms} ms`,
                  'query -> rerank',
                ],
              ].map(([label, value, sub]) => (
                <div
                  key={label}
                  className="rounded-[12px] border border-[#dfe5df] bg-[#fffdf8] p-3.5"
                >
                  <div className="font-mono-dm text-[10px] uppercase tracking-wider text-[#64747a]">
                    {label}
                  </div>
                  <div className="mt-1 text-xl font-extrabold text-[#17232b]">{value}</div>
                  <div className="font-mono-dm mt-0.5 text-[11px] text-[#126b68]">{sub}</div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded-[12px] border border-[#dfe5df] bg-[#fffdf8]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead className="border-b border-[#dfe5df] bg-[#f3f1ec] font-mono-dm text-[10px] uppercase tracking-wider text-[#64747a]">
                  <tr>
                    <th className="px-3.5 py-2.5">Query</th>
                    <th className="px-3.5 py-2.5">Category</th>
                    <th className="px-3.5 py-2.5">Expected</th>
                    <th className="px-3.5 py-2.5">Raw Rank</th>
                    <th className="px-3.5 py-2.5">Reranked Rank</th>
                    <th className="px-3.5 py-2.5 text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfe5df]/70 text-[#17232b]">
                  {coreReport.retrieval.per_query.map((q) => (
                    <tr key={q.id}>
                      <td className="px-3.5 py-2.5 font-medium">{q.question}</td>
                      <td className="px-3.5 py-2.5 font-mono-dm text-[11px] text-[#64747a]">
                        {q.category}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-dm text-[11px]">
                        {q.expected_filename}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-dm text-[11px]">
                        {q.raw_rank ? `#${q.raw_rank}` : 'miss'}
                      </td>
                      <td
                        className={`px-3.5 py-2.5 font-mono-dm text-[11px] font-semibold ${
                          q.reranked_rank === 1
                            ? 'text-[#15803d]'
                            : q.reranked_rank
                              ? 'text-[#d97706]'
                              : 'text-[#dc2626]'
                        }`}
                      >
                        {q.reranked_rank ? `#${q.reranked_rank}` : 'miss'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono-dm text-[11px] text-[#64747a]">
                        {q.retrieval_latency_ms} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Backend Benchmarks */}
          <section className="space-y-3">
            <h3 className="text-base font-extrabold tracking-tight text-[#17232b]">
              Supported LLM Backends
            </h3>
            <div className="grid gap-3 md:grid-cols-3">
              {BACKEND_IDS.map((id) => {
                const b = backendResults[id];
                const loading = Boolean(backendLoading[id]);

                return (
                  <div
                    key={id}
                    className="flex flex-col rounded-[12px] border border-[#dfe5df] bg-[#fffdf8] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono-dm text-[11px] uppercase tracking-wider text-[#64747a]">
                          {id}
                        </div>
                        <div className="mt-0.5 break-all text-sm font-bold text-[#17232b]">
                          {b?.model_name || (loading ? 'Testing...' : id)}
                        </div>
                      </div>
                      {loading ? (
                        <RefreshCw className="h-5 w-5 shrink-0 animate-spin text-[#126b68]" />
                      ) : b?.status === 'passed' ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-[#15803d]" />
                      ) : b?.status === 'error' ? (
                        <XCircle className="h-5 w-5 shrink-0 text-[#dc2626]" />
                      ) : (
                        <MinusCircle className="h-5 w-5 shrink-0 text-[#94a3a8]" />
                      )}
                    </div>

                    {loading && (
                      <div className="mt-3 text-xs text-[#64747a]">
                        Running live probe query...
                      </div>
                    )}

                    {b && !loading && (
                      <>
                        <div className="mt-3 space-y-1 font-mono-dm text-xs text-[#17232b]">
                          <div className="flex justify-between">
                            <span className="text-[#64747a]">Status</span>
                            <span
                              className={
                                b.status === 'passed'
                                  ? 'text-[#15803d]'
                                  : b.status === 'error'
                                    ? 'text-[#dc2626]'
                                    : 'text-[#64747a]'
                              }
                            >
                              {b.status.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#64747a]">Avg latency</span>
                            <span>
                              {b.avg_latency_ms !== null ? `${b.avg_latency_ms} ms` : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#64747a]">Range</span>
                            <span>
                              {b.min_latency_ms !== null && b.max_latency_ms !== null
                                ? `${b.min_latency_ms}–${b.max_latency_ms} ms`
                                : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#64747a]">Avg groundedness</span>
                            <span>
                              {b.avg_groundedness !== null ? pct(b.avg_groundedness) : '—'}
                            </span>
                          </div>
                        </div>

                        {b.error && (
                          <div className="mt-3 break-words rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-700">
                            {b.error}
                          </div>
                        )}

                        {b.status === 'not_configured' && (
                          <div className="mt-3 text-[11px] text-[#64747a]">
                            API key not set in environment variables.
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Core Test Results */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-extrabold tracking-tight text-[#17232b]">
                Unit &amp; Pipeline Test Results
              </h3>
              <span className="font-mono-dm text-[11px] text-[#126b68]">
                {coreReport.tests.passed}/{coreReport.tests.total} passed ·{' '}
                {coreReport.tests.duration_ms} ms
              </span>
            </div>

            <div className="overflow-x-auto rounded-[12px] border border-[#dfe5df] bg-[#fffdf8]">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead className="border-b border-[#dfe5df] bg-[#f3f1ec] font-mono-dm text-[10px] uppercase tracking-wider text-[#64747a]">
                  <tr>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Suite</th>
                    <th className="px-3.5 py-2.5">Test</th>
                    <th className="px-3.5 py-2.5 text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfe5df]/70 text-[#17232b]">
                  {coreReport.tests.results.map((t, idx) => (
                    <tr key={`${t.suite}-${t.name}-${idx}`}>
                      <td className="px-3.5 py-2.5 font-mono-dm text-[11px] font-semibold">
                        <span className={t.passed ? 'text-[#15803d]' : 'text-[#dc2626]'}>
                          {t.passed ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-dm text-[11px] text-[#64747a]">
                        {t.suite}
                      </td>
                      <td className="px-3.5 py-2.5">
                        {t.name}
                        {t.error && (
                          <div className="mt-1 text-[11px] text-red-600">{t.error}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono-dm text-[11px] text-[#64747a]">
                        {t.duration_ms} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
