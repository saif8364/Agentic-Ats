import { api } from "../api.js";
import { el, title, table, badge, empty, date, button } from "../ui.js";
export async function dashboard(main) {
  const [stats, jobs, runs] = await Promise.all([
    api("/dashboard"),
    api("/jobs?limit=5"),
    api("/runs?limit=5"),
  ]);
  main.append(
    title(
      "A clearer view of your next hire.",
      "Bring your roles, candidates, and evidence together in one place.",
      button("+ Create a job", () => {
        location.hash = "jobs";
      }),
    ),
    el(
      "div",
      { class: "stats" },
      [
        ["Active jobs", "jobs", "Roles in your workspace"],
        ["Candidates", "candidates", "Available for review"],
        ["Ranked runs", "runs", "Ready for human review"],
        ["Pending approvals", "approvals", "Waiting for a decision"],
      ].map(([label, key, caption]) =>
        el(
          "div",
          { class: "stat" },
          el("div", { class: "stat-label" }, label),
          el("strong", {}, stats[key]),
          el("small", {}, caption),
        ),
      ),
    ),
  );
  const roles = el(
    "section",
    { class: "panel" },
    el(
      "div",
      { class: "panel-header" },
      el("h2", {}, "Your open roles"),
      el("a", { href: "#jobs", class: "muted" }, "View all roles →"),
    ),
    jobs.items.length
      ? table(
          ["Role", "Requirements", "Created"],
          jobs.items.map((j) => [
            j.title,
            badge(
              j.archived ? "archived" : j.reviewed ? "reviewed" : "pending",
            ),
            date(j.created_at),
          ]),
        )
      : empty(
          "Start with a role",
          "Create a job and review its requirements to begin.",
        ),
  );
  const guide = el(
    "section",
    { class: "callout" },
    el("div", { class: "eyebrow" }, "BUILT FOR CONSIDERED DECISIONS"),
    el("h2", {}, "From a resume to a reason."),
    el(
      "p",
      {},
      "Understand what matched, what is missing, and exactly where the evidence comes from.",
    ),
    el(
      "ol",
      { class: "steps" },
      [
        "Define and review job requirements",
        "Upload resumes and let processing finish",
        "Review the shortlist and supporting evidence",
        "Record an authenticated human decision",
      ].map((s) => el("li", {}, s)),
    ),
  );
  main.append(
    el("div", { class: "two-col" }, roles, guide),
    el(
      "section",
      { class: "panel" },
      el("h2", {}, "Recent workflows"),
      runs.items.length
        ? table(
            ["Run", "Stage", "Status", "Started"],
            runs.items.map((r) => [
              el("a", { href: `#runs/${r.id}` }, r.id.slice(0, 8)),
              r.stage,
              badge(r.status),
              date(r.created_at),
            ]),
          )
        : empty(
            "No workflows yet",
            "Your processing activity will appear here.",
          ),
    ),
  );
}
