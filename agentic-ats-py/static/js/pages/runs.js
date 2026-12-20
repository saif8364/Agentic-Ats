import { deleteButton } from "../cleanup.js";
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
import { date } from "../ui.js";
function downloads(id, item) {
  return el(
    "div",
    { class: "downloads" },
    el(
      "a",
      {
        href: "/api/v1/resumes/" + item.resume_id + "/file",
        download: item.filename,
      },
      "Download resume",
    ),
    el(
      "a",
      {
        href: "/api/v1/runs/" + id + "/rankings/" + item.id + "/report",
        download: "",
      },
      "Match report (.docx)",
    ),
  );
}
function explanation(item, id) {
  return el(
    "div",
    {},
    el("h3", {}, item.filename),
    downloads(id, item),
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
    el(
      "details",
      {},
      el("summary", {}, "Models used"),
      ...item.model_ids.map((name) =>
        el("p", { class: "muted" }, name + " · " + item.model_versions[name]),
      ),
    ),
  );
}
export async function runs(main, reload, id, canDelete) {
  if (!id) {
    const { items } = await api("/runs?limit=100");
    main.append(
      title(
        "Rankings",
        "Choose a job below to see its ranked resumes and download reports.",
        button("Refresh", reload, true),
      ),
      el(
        "section",
        { class: "panel" },
        items.length
          ? table(
              ["Job post", "Date", "Status", ...(canDelete ? ["Actions"] : [])],
              items.map((r) => [
                el("a", { href: `#runs/${r.id}` }, r.job_title),
                date(r.created_at),
                badge(r.status),
                ...(canDelete ? [deleteButton("runs", r, reload)] : []),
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
      run.job_title,
      el(
        "span",
        { class: "run-meta" },
        date(run.created_at),
        badge(run.status),
        run.stage !== run.status ? run.stage.replaceAll("_", " ") : null,
      ),
      button("Refresh", reload, true),
    ),
    el(
      "div",
      { class: "actions" },
      canDelete
        ? deleteButton("runs", run, () => (location.hash = "runs"))
        : null,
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
            ["Criterion", items[0].filename, items[1].filename],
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
  compare.disabled = true;
  const rows = rankings.items.map((item) => [
    el("input", {
      type: "checkbox",
      "aria-label": `Compare candidate ${item.filename}`,
      onchange: (e) => {
        if (e.target.checked) selected.set(item.id, item);
        else selected.delete(item.id);
        compare.disabled = selected.size !== 2;
        for (const box of main.querySelectorAll(".rankings input"))
          box.disabled = selected.size === 2 && !box.checked;
      },
    }),
    item.rank,
    el(
      "div",
      { class: "candidate-file" },
      el("strong", { class: "filename" }, item.filename),
      downloads(id, item),
    ),
    el("span", { class: "score" }, item.score.toFixed(1)),
    item.missing_must_have.join(", ") || "None identified",
    el(
      "div",
      { class: "actions" },
      button(
        "Why this score?",
        () => dialog("Candidate explanation", explanation(item, id)),
        true,
      ),
      !canDelete
        ? null
        : button("Propose decision", () => {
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
      { class: "panel rankings" },
      el(
        "div",
        { class: "panel-header" },
        el("h2", {}, "Ranked resumes"),
        rows.length > 1 ? compare : null,
      ),
      rows.length
        ? table(
            [
              "Compare",
              "Rank",
              "Resume & downloads",
              "Match score",
              "Missing skills",
              "Review",
            ],
            rows,
          )
        : empty(
            "No published rankings",
            run.status === "invalidated"
              ? "A resume was removed. Start a new ranking."
              : run.status === "human_review"
                ? "No matching resumes were found."
                : "Results will appear here when processing finishes.",
          ),
    ),
    el(
      "details",
      { class: "panel" },
      el("summary", {}, "Processing details"),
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
            "Processing details will appear here.",
          ),
    ),
  );
}
