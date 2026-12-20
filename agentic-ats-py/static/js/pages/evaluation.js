import { api } from "../api.js";
import { el, title, table, badge } from "../ui.js";
export async function evaluation(main) {
  const report = await api("/evaluations/latest"),
    r = report.retrieval,
    p = report.parsing;
  main.append(
    title(
      "Evaluation evidence",
      "Actual local measurements, with their limits kept visible.",
    ),
    el(
      "div",
      { class: "callout" },
      el("strong", {}, "Synthetic development corpus"),
      el(
        "p",
        {},
        "These results use generated templates and synthetic relevance labels. They do not satisfy independent human evaluation.",
      ),
      badge(r.target_met ? "target_met" : "target_not_met"),
    ),
    el(
      "div",
      { class: "stats" },
      [
        ["Documents", p.documents],
        ["Parsing failures", `${(100 * p.failure_rate).toFixed(1)}%`],
        ["Skill extraction F1", p.macro_f1.toFixed(3)],
        [
          "Relative nDCG uplift",
          r.relative_ndcg_improvement_percent === null
            ? "Undefined"
            : `${r.relative_ndcg_improvement_percent.toFixed(2)}%`,
        ],
      ].map(([label, value]) =>
        el(
          "div",
          { class: "stat" },
          el("span", { class: "stat-label" }, label),
          el("strong", {}, value),
        ),
      ),
    ),
  );
  main.append(
    el(
      "section",
      { class: "panel" },
      el("h2", {}, "Retrieval ablations"),
      table(
        ["Variant", "Recall@50", "nDCG@10", "95% bootstrap interval", "MRR"],
        Object.entries(r.summary).map(([variant, m]) => [
          variant,
          m.recall.mean.toFixed(4),
          m.ndcg.mean.toFixed(4),
          `${m.ndcg.lower.toFixed(4)} – ${m.ndcg.upper.toFixed(4)}`,
          m.mrr.mean.toFixed(4),
        ]),
      ),
      el(
        "p",
        { class: "muted" },
        `Two-sided paired permutation p = ${r.significance.p_value.toFixed(4)} · ${r.queries.length} queries · Seed ${r.significance.seed}. The final 10% improvement and significance target is not established.`,
      ),
    ),
    el(
      "section",
      { class: "panel" },
      el("h2", {}, "Measured local latency"),
      table(
        ["Stage", "Observations", "p50", "p95"],
        Object.entries(report.performance.latency).map(([name, v]) => [
          name,
          v.count,
          `${v.p50_ms.toFixed(1)} ms`,
          `${v.p95_ms.toFixed(1)} ms`,
        ]),
      ),
      el(
        "p",
        { class: "muted" },
        "Local model API charges: 0. Hardware and energy costs remain unmeasured.",
      ),
    ),
    el(
      "section",
      { class: "panel" },
      el("h2", {}, "Scope and limitations"),
      el(
        "ul",
        {},
        [...p.limitations, ...r.limitations, report.performance.notes].map(
          (text) => el("li", { class: "muted" }, text),
        ),
      ),
    ),
  );
}
