import 'dotenv/config';
import { getSettings } from '../server/config.ts';
import { runFullEvaluation } from '../server/evaluation/benchmark.ts';

const settings = getSettings();
const report = await runFullEvaluation(settings);

console.log('\n=== RETRIEVAL RECALL@K ===');
console.log(
  `Queries: ${report.retrieval.num_queries} | Docs: ${report.retrieval.num_documents} | Chunks: ${report.retrieval.num_chunks}`,
);
console.log(
  `Raw TF-IDF  -> R@1: ${(report.retrieval.raw_recall_at_1 * 100).toFixed(1)}% | R@2: ${(report.retrieval.raw_recall_at_2 * 100).toFixed(1)}% | R@3: ${(report.retrieval.raw_recall_at_3 * 100).toFixed(1)}% | MRR: ${report.retrieval.raw_mrr}`,
);
console.log(
  `Reranked    -> R@1: ${(report.retrieval.reranked_recall_at_1 * 100).toFixed(1)}% | R@2: ${(report.retrieval.reranked_recall_at_2 * 100).toFixed(1)}% | R@3: ${(report.retrieval.reranked_recall_at_3 * 100).toFixed(1)}% | MRR: ${report.retrieval.reranked_mrr}`,
);
console.log(
  `Retrieval Latency -> avg: ${report.retrieval.avg_retrieval_latency_ms} ms | p95: ${report.retrieval.p95_retrieval_latency_ms} ms`,
);

console.log('\n=== BACKEND BENCHMARKS ===');
for (const b of report.backends) {
  console.log(
    `- ${b.model_name}: status=${b.status} avg_latency=${b.avg_latency_ms ?? 'n/a'}ms avg_groundedness=${b.avg_groundedness ?? 'n/a'}${b.error ? ` error="${b.error}"` : ''}`,
  );
}

console.log('\n=== TEST SUITE ===');
console.log(
  `Total: ${report.tests.total} | Passed: ${report.tests.passed} | Failed: ${report.tests.failed} | Duration: ${report.tests.duration_ms} ms`,
);
for (const t of report.tests.results) {
  console.log(`  [${t.passed ? 'PASS' : 'FAIL'}] ${t.suite} :: ${t.name} (${t.duration_ms} ms)${t.error ? ` -> ${t.error}` : ''}`);
}

if (report.tests.failed > 0) {
  process.exit(1);
}
