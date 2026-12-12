import { api } from "../api.js";
import {
  el,
  title,
  table,
  badge,
  empty,
  button,
  dialog,
  notify,
  field,
} from "../ui.js";
function explanation(item) {
  return el(
    "div",
    {},
    el("p", { class: "score" }, `${item.score.toFixed(1)} / 100`),
    el("p", { class: "muted" }, item.uncertainty),
    table(
      ["Criterion", "Score", "Weight"],
      Object.entries(item.scores).map(([k, v]) => [
        k,
        `${Math.round(v * 100)} / 100`,
        `${item.weights[k]}%`,
      ]),
    ),
    el("h3", {}, "Missing must-have requirements"),
    el("p", {}, item.missing_must_have.join(", ") || "None identified"),
    el("h3", {}, "Supporting evidence"),
    ...item.evidence.map((e) =>
      el(
        "blockquote",
        { class: "evidence" },
        e.text,
        el(
          "small",
          {},
          `${e.criterion} · ${e.page ? `Page ${e.page}` : `Paragraph ${e.paragraph ?? "unknown"}`} · ${e.model_id}`,
        ),
      ),
    ),
    el("p", { class: "muted" }, `Models: ${item.model_ids.join(", ")}`),
    el(
      "a",
      { href: `/api/v1/resumes/${item.resume_id}/file` },
      "Download original resume",
    ),
  );
}
export async function runs(main, reload, id) {
  if (!id) {
    const { items } = await api("/runs?limit=100");
    main.append(
      title(
        "Agent workflows",
        "Follow real processing stages, tools, and review checkpoints.",
        button("Refresh", reload, true),
      ),
      el(
        "section",
        { class: "panel" },
        items.length
          ? table(
              ["Run", "Stage", "Status", "Attempts"],
              items.map((r) => [
                el("a", { href: `#runs/${r.id}` }, r.id.slice(0, 8)),
                r.stage.replaceAll("_", " "),
                badge(r.status),
                r.attempts,
              ]),
            )
          : empty(
              "No workflows yet",
              "Start a ranking run from a reviewed job.",
            ),
      ),
    );
    return;
  }
  const [run, traces, rankings] = await Promise.all([
    api(`/runs/${id}`),
    api(`/runs/${id}/traces`),
    api(`/runs/${id}/rankings`),
  ]);
  if (["queued", "running"].includes(run.status))
    main.setAttribute("data-poll-run", "");
  main.append(
    title(
      "Workflow review",
      el(
        "span",
        { class: "run-meta" },
        "Run " + id.slice(0, 8),
        badge(run.status),
        run.stage !== run.status ? run.stage.replaceAll("_", " ") : null,
      ),
      button("Refresh", reload, true),
    ),
    el(
      "div",
      { class: "actions" },
      run.error_code ? el("span", { class: "error" }, run.error_code) : null,
      run.status === "failed"
        ? button("Retry run", async () => {
            try {
              await api(`/runs/${id}/retry`, { method: "POST", body: {} });
              await reload();
            } catch (e) {
              notify(e.message);
            }
          })
        : null,
    ),
  );
  const selected = new Map();
  const compare = button(
    "Compare 2 candidates",
    () => {
      if (selected.size !== 2) {
        notify("Select exactly two candidates");
        return;
      }
      const items = [...selected.values()];
      dialog(
        "Candidate comparison",
        el(
          "div",
          {},
          table(
            ["Criterion", items[0].id.slice(0, 8), items[1].id.slice(0, 8)],
            ["score", ...Object.keys(items[0].scores)].map((key) => [
              key,
              ...items.map((c) =>
                key === "score"
                  ? c.score.toFixed(1)
                  : `${Math.round(c.scores[key] * 100)} / 100`,
              ),
            ]),
          ),
          el(
            "p",
            { class: "muted" },
            "Compare source evidence before making a decision.",
          ),
        ),
      );
    },
    true,
  );
  const rows = rankings.items.map((item) => [
    el("input", {
      type: "checkbox",
      "aria-label": `Compare candidate ${item.id.slice(0, 8)}`,
      onchange: (e) => {
        if (e.target.checked) selected.set(item.id, item);
        else selected.delete(item.id);
      },
    }),
    item.rank,
    item.id.slice(0, 8),
    el("span", { class: "score" }, item.score.toFixed(1)),
    item.missing_must_have.join(", ") || "None identified",
    el(
      "div",
      { class: "actions" },
      button(
        "Evidence",
        () => dialog("Candidate explanation", explanation(item)),
        true,
      ),
      button("Propose decision", () => {
        const action = el(
            "select",
            {},
            ["shortlist", "reject", "offer"].map((value) =>
              el("option", { value }, value),
            ),
          ),
          reason = el("textarea", { required: true, minLength: 5 });
        const form = el(
          "form",
          {},
          field("Proposed action", action),
          field("Reason for the decision", reason),
          el(
            "p",
            { class: "muted" },
            "A reviewer must explicitly approve or decline this proposal.",
          ),
          el("button", { type: "submit" }, "Send for human review"),
        );
        form.onsubmit = async (e) => {
          e.preventDefault();
          try {
            await api("/approvals", {
              method: "POST",
              body: {
                run_id: id,
                candidate_id: item.id,
                action: action.value,
                reason: reason.value,
              },
            });
            document.querySelector("dialog").close();
            notify("Decision submitted for review");
          } catch (error) {
            notify(error.message);
          }
        };
        dialog("Propose a decision", form);
      }),
    ),
  ]);
  main.append(
    el(
      "section",
      { class: "panel" },
      el(
        "div",
        { class: "panel-header" },
        el("h2", {}, "Ranked shortlist"),
        compare,
      ),
      rows.length
        ? table(
            [
              "Compare",
              "Rank",
              "Candidate",
              "Match score",
              "Missing must-haves",
              "Review",
            ],
            rows,
          )
        : empty(
            "No published rankings",
            "The worker will publish verified results when processing finishes.",
          ),
    ),
    el(
      "section",
      { class: "panel" },
      el("h2", {}, "Execution trace"),
      traces.items.length
        ? table(
            ["Agent", "Tool", "Duration", "Status"],
            traces.items.map((t) => [
              t.agent,
              t.tool ?? "Stage",
              `${Math.round(t.duration_ms)} ms`,
              badge(t.status),
            ]),
          )
        : empty(
            "Waiting for execution",
            "Start the background worker to process queued runs.",
          ),
    ),
  );
}
