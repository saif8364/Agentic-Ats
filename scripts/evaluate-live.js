import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { readConfig } from "../backend/src/config/env.js";
import { parseResume } from "../backend/src/ingestion/parse.js";
import { createEmbedder } from "../backend/src/models/local.js";
import { ChromaStore } from "../backend/src/retrieval/vector-store/chroma.js";
import { BM25 } from "../backend/src/retrieval/bm25.js";
import { reciprocalRankFusion } from "../backend/src/retrieval/rrf.js";
import { rankCandidate } from "../backend/src/ranking/rank.js";
import { defaultWeights } from "../backend/src/ranking/score.js";
import { redact } from "../backend/src/security/content.js";
const config = readConfig(),
  embed = createEmbedder(config),
  store = new ChromaStore(config),
  workspace = randomUUID(),
  collection = `eval_${workspace.replaceAll("-", "")}`,
  manifest = JSON.parse(
    await readFile("evaluation/golden-set/manifest.json", "utf8"),
  );
const documents = [];
const timings = [];
for (const item of manifest) {
  const start = performance.now(),
    document = await parseResume(item.file, item.format, config);
  documents.push({
    ...item,
    candidate_id: item.id,
    document,
    text: redact(document.sections.map((s) => s.text).join("\n")),
  });
  timings.push({ stage: "parse", duration_ms: performance.now() - start });
}
const queries = [];
try {
  const vectors = await embed(documents.map((d) => d.text));
  await store.upsert(
    collection,
    documents.map((d, i) => ({
      id: d.id,
      vector: vectors[i],
      metadata: {
        workspace_id: workspace,
        candidate_id: d.id,
        resume_id: d.id,
        chunk_id: "document",
      },
    })),
  );
  const bm25 = new BM25(documents);
  for (const role of [...new Set(documents.map((d) => d.role))]) {
    const sample = documents.find((d) => d.role === role),
      job = {
        title: role,
        description: `Recruit a ${role}`,
        requirements: {
          required: sample.expected_skills,
          preferred: [],
          experience: 3,
          qualifications: [],
          certifications: [],
          responsibilities: [],
          ambiguous: [],
        },
        weights: defaultWeights,
      };
    const query = JSON.stringify(job.requirements),
      start = performance.now();
    const sparse = bm25.search(query, 50),
      dense = await store.search(
        collection,
        (await embed([query]))[0],
        workspace,
        50,
      ),
      hybrid = reciprocalRankFusion({ bm25: sparse, dense });
    timings.push({ stage: "retrieve", duration_ms: performance.now() - start });
    const ranked = [];
    for (const hit of hybrid) {
      const t = performance.now();
      ranked.push(
        await rankCandidate(
          job,
          documents.find((d) => d.id === hit.id),
          config,
        ),
      );
      timings.push({ stage: "rerank", duration_ms: performance.now() - t });
    }
    ranked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const qrels = Object.fromEntries(
      documents.map((d) => [
        d.id,
        d.role === role
          ? 3
          : d.expected_skills.some((s) => sample.expected_skills.includes(s))
            ? 1
            : 0,
      ]),
    );
    queries.push({
      id: role,
      qrels,
      rankings: {
        bm25: sparse.map((x) => x.id),
        dense: dense.map((x) => x.id),
        hybrid: hybrid.map((x) => x.id),
        reranked: ranked.map((x) => x.id),
      },
    });
    console.log("Evaluated:", role);
  }
  await mkdir("evaluation/results", { recursive: true });
  await writeFile(
    "evaluation/results/ablation-input.json",
    JSON.stringify({ provenance: "synthetic-development", queries }, null, 2),
  );
  const latency = Object.fromEntries(
    ["parse", "retrieve", "rerank"].map((stage) => {
      const values = timings
        .filter((t) => t.stage === stage)
        .map((t) => t.duration_ms)
        .sort((a, b) => a - b);
      return [
        stage,
        {
          count: values.length,
          p50_ms: values[Math.floor(values.length * 0.5)],
          p95_ms:
            values[
              Math.min(values.length - 1, Math.floor(values.length * 0.95))
            ],
        },
      ];
    }),
  );
  await writeFile(
    "evaluation/results/performance.json",
    JSON.stringify(
      {
        corpus: 50,
        queries: queries.length,
        latency,
        model_api_cost: 0,
        hardware_energy_cost: null,
        model_ids: [config.EMBEDDING_MODEL, config.RERANKER_MODEL],
        notes:
          "Synthetic corpus; local CPU inference. No paid API requests. Whole-document dense ablation; production indexes chunks.",
      },
      null,
      2,
    ),
  );
  const lines = ["query_id,candidate_id,reviewer_id,grade,reason"];
  for (const q of queries)
    for (const id of new Set(Object.values(q.rankings).flat()))
      lines.push(`${q.id},${id},,,`);
  await writeFile("evaluation/results/annotation-pool.csv", lines.join("\n"));
} finally {
  await store.client.deleteCollection({ name: collection });
}
