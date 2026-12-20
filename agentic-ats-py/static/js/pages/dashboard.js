import { manage } from "../cleanup.js";
import { api, all } from "../api.js";
import { el, button, filename, notify, date, badge, empty } from "../ui.js";
import { editJob } from "./jobs.js";
import { uploader } from "./resumes.js";
import { icon } from "../icons.js";

export async function dashboard(main, jobId, role, reload) {
  const [stats, jobs, recent, files] = await Promise.all([
    api("/dashboard"),
    all("/jobs"),
    api("/runs?limit=5"),
    all("/resumes"),
  ]);
  const roles = jobs.filter((j) => !j.archived);
  const chosen = new Set();
  const select = el("select", { "aria-label": "Job post" });
  const info = el("div", { class: "job-info" });
  const list = el("div", { class: "file-list" });
  const search = el("input", {
    type: "search",
    placeholder: "Find a resume",
    "aria-label": "Find a resume",
  });
  const count = el("strong");
  const hint = el("span", { class: "muted", role: "status" });
  let records = files,
    busy = false,
    submitting = false,
    timer,
    revision = 0;
  const current = () => roles.find((j) => j.id === select.value);
  const start = button("Rank resumes", async () => {
    if (start.disabled) return;
    submitting = true;
    update();
    try {
      const job = current();
      const result = await api("/jobs/" + job.id + "/runs", {
        method: "POST",
        body: { version: job.version, resume_ids: [...chosen] },
      });
      location.hash = "runs/" + result.id;
    } catch (error) {
      submitting = false;
      update();
      notify(error.message);
    }
  });
  function update() {
    const job = current();
    const selected = records.filter((r) => chosen.has(r.id));
    const failed = selected.some((r) => r.status === "failed");
    const waiting = selected.some((r) => r.status !== "ready");
    count.textContent = chosen.size + " selected";
    hint.textContent = busy
      ? "Uploading files..."
      : !job
        ? "Choose a job first."
        : !job.reviewed
          ? "Review the job before ranking."
          : !chosen.size
            ? "Upload or select at least one resume."
            : failed
              ? "Uncheck failed files or retry in Resumes."
              : waiting
                ? "Preparing your resumes..."
                : chosen.size > 500
                  ? "Select up to 500 files."
                  : "Ready to compare against " + job.title;
    start.disabled =
      busy ||
      submitting ||
      !job?.reviewed ||
      !chosen.size ||
      waiting ||
      chosen.size > 500;
    start.textContent = submitting ? "Starting..." : "Rank resumes";
  }
  function saved(job) {
    const i = roles.findIndex((j) => j.id === job.id);
    if (i === -1) roles.unshift(job);
    else roles[i] = job;
    showJobs(job.id);
    shortcuts.querySelector('[href="#jobs"] strong').textContent = roles.length;
  }
  function showJobs(id) {
    select.replaceChildren(
      el("option", { value: "" }, "Choose a job post"),
      ...roles.map((j) =>
        el("option", { value: j.id }, j.title + (j.reviewed ? "" : " (draft)")),
      ),
    );
    select.value = roles.some((j) => j.id === id) ? id : "";
    select.disabled = !roles.length;
    select.onchange = () => {
      const job = current();
      info.replaceChildren();
      if (job)
        info.append(
          el(
            "span",
            { class: "muted" },
            job.requirements.required?.length
              ? "Required: " + job.requirements.required.join(", ")
              : "Check the skills for this role.",
          ),
          button(
            job.reviewed ? "Edit job" : "Review job",
            () => editJob(job, saved),
            true,
          ),
        );
      else if (!roles.length)
        info.append("Create your first job to get started.");
      update();
    };
    select.onchange();
  }
  const visible = () =>
    records.filter((r) =>
      filename(r).toLowerCase().includes(search.value.toLowerCase()),
    );
  function showFiles() {
    list.replaceChildren(
      ...visible().map((r) =>
        el(
          "label",
          { class: "file-row" },
          el("input", {
            type: "checkbox",
            checked: chosen.has(r.id),
            onchange: (e) => {
              if (e.target.checked) chosen.add(r.id);
              else chosen.delete(r.id);
              update();
            },
          }),
          icon("resumes"),
          el("span", { class: "filename", title: filename(r) }, filename(r)),
          badge(r.status),
        ),
      ),
    );
    if (!list.childElementCount && records.length)
      list.append(el("p", { class: "muted" }, "No files match your search."));
    tools.hidden = !records.length;
    list.hidden = !records.length;
    update();
  }
  const tools = el(
    "div",
    { class: "file-tools" },
    search,
    button(
      "Select all",
      () => {
        for (const r of visible()) if (r.status === "ready") chosen.add(r.id);
        showFiles();
      },
      true,
    ),
    button(
      "Clear",
      () => {
        chosen.clear();
        showFiles();
      },
      true,
    ),
  );
  search.oninput = showFiles;
  async function refresh() {
    const request = ++revision;
    const fresh = await all("/resumes");
    if (request !== revision) return;
    records = fresh;
    shortcuts.querySelector('[href="#resumes"] strong').textContent = new Set(
      records.map((r) => r.candidate_id),
    ).size;
    const available = new Set(records.map((r) => r.id));
    for (const id of chosen) if (!available.has(id)) chosen.delete(id);
    showFiles();
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (
      records.some((r) =>
        ["queued", "processing", "running"].includes(r.status),
      )
    )
      timer = setTimeout(async () => {
        if (!main.isConnected) return;
        try {
          await refresh();
        } catch {
          notify("Could not check resume progress. Refresh to try again.");
        }
      }, 2500);
  }
  const upload = uploader(
    async (items) => {
      for (const file of items) if (file.id) chosen.add(file.id);
      search.value = "";
      await refresh();
    },
    (value) => {
      busy = value;
      update();
    },
  );
  const step = (number, text) =>
    el("h2", { class: "step-heading" }, el("span", {}, number), text);
  const card = el(
    "section",
    { class: "panel rank-card" },
    step("1", "Choose a job"),
    el(
      "div",
      { class: "job-picker" },
      select,
      button("+ New job", () => editJob(null, saved), true),
    ),
    info,
    step("2", "Add resumes"),
    upload,
    tools,
    list,
    el("div", { class: "rank-footer" }, el("div", {}, count, hint), start),
  );
  const history = el(
    "section",
    { class: "panel history" },
    el(
      "div",
      { class: "panel-header" },
      el("h2", {}, "Recent rankings"),
      el("a", { href: "#runs" }, "View all"),
    ),
    recent.items.length
      ? recent.items.map((run) =>
          el(
            "a",
            { class: "history-item", href: "#runs/" + run.id },
            el(
              "div",
              {},
              el("strong", {}, run.job_title),
              el("small", {}, date(run.created_at)),
            ),
            badge(run.status),
          ),
        )
      : empty("No results yet", "Your ranked resumes will appear here."),
  );
  const shortcuts = el(
    "div",
    { class: "shortcuts" },
    ...[
      ["jobs", "Open jobs", stats.jobs],
      ["resumes", "Candidates", stats.candidates],
      ["runs", "Rankings", stats.runs],
      ["approvals", "Pending approvals", stats.approvals],
    ].map(([id, label, total]) =>
      el("a", { href: "#" + id }, icon(id), label, el("strong", {}, total)),
    ),
  );
  main.className = "home";
  main.append(
    el(
      "div",
      { class: "panel-header" },
      el("h1", {}, role === "reviewer" ? "Your workspace" : "Rank resumes"),
      role === "reviewer"
        ? null
        : button("Clean up", () => manage(reload), true),
    ),
    el(
      "div",
      { class: "home-grid" },
      role === "reviewer" ? null : card,
      el("div", {}, history, shortcuts),
    ),
  );
  showJobs(jobId);
  showFiles();
  if (role !== "reviewer") schedule();
}
