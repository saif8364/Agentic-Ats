import { readFile, writeFile, mkdir } from "node:fs/promises";
import { parseResume } from "../backend/src/ingestion/parse.js";
import { validateEvidence } from "../backend/src/ranking/score.js";
import { readConfig } from "../backend/src/config/env.js";
import { extractionMetrics } from "../evaluation/metrics/index.js";
const config = readConfig(),
  manifest = JSON.parse(
    await readFile("evaluation/golden-set/manifest.json", "utf8"),
  ),
  items = [];
for (const expected of manifest) {
  const start = performance.now();
  try {
    const document = await parseResume(expected.file, expected.format, config),
      actual = [...new Set(document.fields.map((f) => f.normalized_value))];
    items.push({
      id: expected.id,
      format: expected.format,
      scanned: expected.scanned,
      ...extractionMetrics(expected.expected_skills, actual),
      evidence_span_accuracy: document.fields.length
        ? document.fields.filter((f) =>
            validateEvidence(document, f.source_span),
          ).length / document.fields.length
        : null,
      latency_ms: performance.now() - start,
      failed: false,
    });
  } catch (error) {
    items.push({
      id: expected.id,
      failed: true,
      error: error.message,
      latency_ms: performance.now() - start,
    });
  }
}
const passed = items.filter((i) => !i.failed),
  mean = (key) =>
    passed.reduce((sum, i) => sum + (i[key] ?? 0), 0) / (passed.length || 1),
  report = {
    provenance: "synthetic-template-development",
    documents: items.length,
    failure_rate: (items.length - passed.length) / items.length,
    macro_precision: mean("precision"),
    macro_recall: mean("recall"),
    macro_f1: mean("f1"),
    evidence_span_accuracy: mean("evidence_span_accuracy"),
    items,
    limitations: [
      "Repeated synthetic templates do not establish real-resume accuracy.",
      "Only dictionary skill extraction and source spans evaluated; employment dates, qualification structure and accomplishments remain unmeasured.",
      "OCR measured on five clean synthetic scans only.",
    ],
  };
await mkdir("evaluation/results", { recursive: true });
await writeFile(
  "evaluation/results/parsing.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify({ ...report, items: undefined }, null, 2));
if (report.failure_rate > 0) process.exitCode = 1;
