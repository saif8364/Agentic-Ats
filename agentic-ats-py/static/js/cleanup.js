import { api, all } from "./api.js";
import { el, button, dialog, notify, showError, filename } from "./ui.js";

const labels = { jobs: "Jobs", runs: "Rankings", candidates: "Resumes" };
function describe(kind, row) {
  if (kind === "jobs") return row.title + (row.archived ? " (archived)" : "");
  if (kind === "runs")
    return row.job_title + " · " + new Date(row.created_at).toLocaleString();
  return filename(row);
}
function key(kind, row) {
  return kind === "candidates" ? row.candidate_id : row.id;
}

export function deleteButton(kind, row, reload) {
  const action = button("Delete", () => review(kind, [row], reload), true);
  action.classList.add("delete-item");
  return action;
}
export function manage(reload) {
  const type = el(
    "select",
    { "aria-label": "What to delete" },
    Object.entries(labels).map(([value, text]) =>
      el("option", { value }, text),
    ),
  );
  const list = el("div", { class: "cleanup-list" });
  const search = el("input", {
    type: "search",
    placeholder: "Search by name",
    "aria-label": "Search by name",
  });
  const selected = new Set();
  let rows = [],
    visible = [],
    revision = 0;
  const next = button("Review deletion", () =>
    review(
      type.value,
      rows.filter((row) => selected.has(key(type.value, row))),
      reload,
    ),
  );
  const toggle = button(
    "Select all",
    () => {
      const add = visible.some((row) => !selected.has(key(type.value, row)));
      for (const row of visible)
        if (add) selected.add(key(type.value, row));
        else selected.delete(key(type.value, row));
      draw();
    },
    true,
  );
  const count = el("span", { role: "status" });
  function update() {
    toggle.disabled = !visible.length;
    toggle.textContent =
      visible.length &&
      visible.every((row) => selected.has(key(type.value, row)))
        ? "Clear selection"
        : "Select all shown";
    count.textContent =
      selected.size +
      " selected" +
      (selected.size > 1000 ? " · Select up to 1,000 at a time" : "");
    next.disabled = !selected.size || selected.size > 1000;
  }
  function draw() {
    const kind = type.value;
    visible = rows.filter((row) =>
      describe(kind, row)
        .toLowerCase()
        .includes(search.value.toLowerCase().trim()),
    );
    list.replaceChildren(
      ...visible.map((row) => {
        const id = key(kind, row);
        return el(
          "label",
          { class: "checkbox" },
          el("input", {
            type: "checkbox",
            checked: selected.has(id),
            onchange: (e) => {
              if (e.target.checked) selected.add(id);
              else selected.delete(id);
              update();
            },
          }),
          describe(kind, row),
        );
      }),
    );
    if (!visible.length)
      list.textContent = rows.length
        ? "No matches."
        : "Nothing here to delete.";
    update();
  }
  async function load() {
    const ticket = ++revision;
    selected.clear();
    search.value = "";
    rows = [];
    draw();
    search.disabled = true;
    list.textContent = "Loading…";
    try {
      const data = await all(
        type.value === "candidates" ? "/resumes" : "/" + type.value,
      );
      if (ticket !== revision) return;
      rows = data;
      search.disabled = false;
      draw();
    } catch (error) {
      if (ticket === revision) list.textContent = error.message;
    }
  }
  type.onchange = load;
  search.oninput = draw;
  dialog(
    "Clean up dashboard",
    el(
      "div",
      { class: "cleanup" },
      el("div", { class: "cleanup-filter" }, type, search),
      el("div", { class: "actions" }, toggle, count),
      list,
      el("div", { class: "actions" }, button("Cancel", close, true), next),
    ),
  );
  load();
}
function close() {
  document.querySelector("#detail-dialog").close();
}
function review(kind, rows, reload) {
  const body = { [kind]: [...new Set(rows.map((row) => key(kind, row)))] };
  const area = el("div", { class: "cleanup" });
  const cancel = button("Cancel", close, true);
  dialog("Review deletion", area);
  async function preview() {
    area.replaceChildren(el("p", {}, "Checking linked items…"), cancel);
    try {
      const data = await api("/cleanup/preview", { method: "POST", body });
      if (!area.isConnected || !area.closest("dialog").open) return;
      const confirm = button("Delete permanently", async () => {
        confirm.disabled = true;
        try {
          await api("/cleanup", {
            method: "POST",
            body: { ...body, token: data.token },
          });
          if (area.isConnected) close();
          notify(
            data.resumes
              ? "Files erased. Temporary search indexes are checked in the background."
              : "Deleted successfully.",
          );
          await reload();
        } catch (error) {
          showError(area, error);
          if (error.status === 409)
            confirm.replaceWith(button("Check again", preview, true));
          else confirm.disabled = false;
        }
      });
      confirm.className = "danger";
      const summary = [
        [data.jobs, "job"],
        [data.runs, "ranking"],
        [data.resumes, "resume"],
      ]
        .filter(([n]) => n)
        .map(([n, name]) => n + " " + name + (n === 1 ? "" : "s"))
        .join(", ");
      area.replaceChildren(
        el("strong", {}, "Delete " + summary + "?"),
        el(
          "div",
          { class: "cleanup-list" },
          rows.map((row) => el("div", {}, describe(kind, row))),
        ),
        el(
          "div",
          {},
          kind === "jobs"
            ? "All rankings for these jobs will be deleted. Your resumes will stay available."
            : kind === "runs"
              ? "Your jobs and resumes will stay available."
              : "This erases the selected candidates’ files and removes rankings that used them. Your jobs will stay available.",
        ),
        data.unscoped
          ? el(
              "div",
              {},
              data.unscoped +
                " rankings with no saved resume list are included for privacy.",
            )
          : el("span", { hidden: true }),
        data.pending
          ? el("div", {}, "Pending proposals to withdraw: " + data.pending)
          : el("span", { hidden: true }),
        el(
          "small",
          {},
          "Reviewed decisions and audit records are kept. You can’t undo this deletion.",
        ),
        el("div", { class: "actions" }, cancel, confirm),
      );
      cancel.focus();
    } catch (error) {
      area.replaceChildren(cancel);
      showError(area, error);
    }
  }
  preview();
}
