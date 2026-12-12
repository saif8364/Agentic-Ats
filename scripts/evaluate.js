import { readFile, writeFile, mkdir } from "node:fs/promises";
import {
  metrics,
  bootstrap,
  pairedPermutation,
} from "../evaluation/metrics/index.js";
const input = process.argv[2];
if (!input) {
  console.error(
    "Usage: npm run evaluate -- path/to/ablation-input.json. Requires real rankings for bm25, dense, hybrid, reranked and explicit judgment provenance.",
  );
  process.exitCode = 1;
} else {
  const data = JSON.parse(await readFile(input, "utf8"));
  const variants = ["bm25", "dense", "hybrid", "reranked"];
  if (
    !["synthetic-development", "independent-human-adjudicated"].includes(
      data.provenance,
    ) ||
    !data.queries?.length
  )
    throw new Error("Missing provenance or queries");
  const perQuery = data.queries.map((q) => {
    if (
      !q.id ||
      !q.qrels ||
      variants.some((v) => !Array.isArray(q.rankings?.[v]))
    )
      throw new Error("All four variants must use identical queries and qrels");
    if (
      Object.values(q.qrels).some((g) => !Number.isInteger(g) || g < 0 || g > 3)
    )
      throw new Error("Invalid relevance grade");
    return {
      id: q.id,
      ...Object.fromEntries(
        variants.map((v) => [v, metrics(q.rankings[v], q.qrels)]),
      ),
    };
  });
  const summary = Object.fromEntries(
    variants.map((v) => [
      v,
      Object.fromEntries(
        ["recall", "ndcg", "mrr"].map((m) => [
          m,
          bootstrap(perQuery.map((q) => q[v][m])),
        ]),
      ),
    ]),
  );
  const baseline = summary.bm25.ndcg.mean,
    improvement = baseline
      ? ((summary.reranked.ndcg.mean - baseline) / baseline) * 100
      : null;
  const significance = pairedPermutation(
    perQuery.map((q) => q.bm25.ndcg),
    perQuery.map((q) => q.reranked.ndcg),
  );
  const report = {
    provenance: data.provenance,
    queries: perQuery,
    summary,
    relative_ndcg_improvement_percent: improvement,
    significance,
    target_met:
      data.provenance === "independent-human-adjudicated" &&
      improvement >= 10 &&
      significance.p_value < 0.05,
    limitations: [
      "Unjudged results are treated as zero relevance; use pooled judgments.",
      "Statistical results do not establish fairness or parsing quality.",
    ],
  };
  await mkdir("evaluation/results", { recursive: true });
  await writeFile(
    "evaluation/results/latest.json",
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        provenance: report.provenance,
        query_count: perQuery.length,
        relative_ndcg_improvement_percent: improvement,
        p_value: significance.p_value,
        target_met: report.target_met,
      },
      null,
      2,
    ),
  );
}
