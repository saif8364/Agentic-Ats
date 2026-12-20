import { api, setCsrf } from "./api.js";
import {
  el,
  button,
  title,
  table,
  badge,
  empty,
  dialog,
  notify,
  field,
  showError,
  date,
} from "./ui.js";
import { dashboard } from "./pages/dashboard.js";
import { jobs } from "./pages/jobs.js";
import { resumes } from "./pages/resumes.js";
import { runs } from "./pages/runs.js";
import { evaluation } from "./pages/evaluation.js";
const main = document.querySelector("#main");
let user,
  renderId = 0;
import { icon } from "./icons.js";
const links = [
  ["dashboard", "Overview"],
  ["jobs", "Jobs"],
  ["resumes", "Resumes"],
  ["runs", "Rankings"],
  ["approvals", "Human approvals"],
  ["models", "Model registry"],
  ["evaluation", "Evaluation"],
  ["privacy", "Audit & privacy"],
];
const toggle = document.querySelector("#menu-toggle");
const sidebar = document.querySelector("aside");
function setMenu(open) {
  sidebar.classList.toggle("open", open);
  toggle.setAttribute("aria-expanded", String(open));
  toggle.replaceChildren(
    icon(open ? "close" : "menu"),
    open ? "Close" : "Menu",
  );
}
toggle.onclick = () => setMenu(!sidebar.classList.contains("open"));
sidebar.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sidebar.classList.contains("open")) {
    setMenu(false);
    toggle.focus();
  }
});
sidebar.addEventListener("click", (event) => {
  if (event.target.closest("a") && sidebar.classList.contains("open")) {
    setMenu(false);
    main.focus();
  }
});
document.querySelector("#detail-dialog").addEventListener("close", (event) => {
  if (!event.target.open)
    document.querySelector("#dialog-content").replaceChildren();
});
document.querySelector("#close-dialog").onclick = () =>
  document.querySelector("dialog").close();
function navigation() {
  const nav = document.querySelector("#navigation");
  if (!nav.childElementCount) {
    toggle.hidden = false;
    setMenu(false);
    for (const [id, label] of links) {
      if (id === "privacy" && user.role === "recruiter") continue;
      if (id === "models") nav.append(el("hr"));
      nav.append(el("a", { href: "#" + id }, icon(id), label));
    }
    const signOut = button(
      icon("logout"),
      async () => {
        try {
          await api("/auth/logout", { method: "POST" });
          user = null;
          setCsrf(null);
          login();
        } catch (e) {
          notify(e.message);
        }
      },
      true,
    );
    signOut.setAttribute("aria-label", "Sign out");
    signOut.title = "Sign out";
    document
      .querySelector("#account")
      .replaceChildren(
        el(
          "span",
          { class: "avatar", "aria-hidden": "true" },
          user.email[0].toUpperCase(),
        ),
        el(
          "div",
          { class: "identity" },
          el("strong", { title: user.email }, user.email),
          el("span", {}, user.role),
        ),
        signOut,
      );
  }
  const current = location.hash.split("/")[0] || "#dashboard";
  for (const link of nav.querySelectorAll("a")) {
    if (link.hash === current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
function login() {
  toggle.hidden = true;
  setMenu(false);
  document.querySelector("#page-name").textContent = "Sign in";

  main.replaceChildren(
    el(
      "div",
      { class: "login" },
      el("div", { class: "eyebrow" }, "MERIDIAN · PYTHON EDITION"),
      el("h1", {}, "Good decisions start here."),
      el("p", { class: "intro" }, "Sign in to your recruitment workspace."),
      el("div", { class: "panel" }),
    ),
  );
  document.querySelector("#navigation").replaceChildren();
  document.querySelector("#account").replaceChildren();
  const email = el("input", {
      type: "email",
      required: true,
      autocomplete: "username",
    }),
    password = el("input", {
      type: "password",
      required: true,
      autocomplete: "current-password",
    }),
    form = el(
      "form",
      {},
      field("Email address", email),
      field("Password", password),
      el("button", { type: "submit" }, "Sign in"),
      el(
        "p",
        { class: "muted" },
        "Accounts are provisioned by your workspace administrator.",
      ),
    );
  main.querySelector(".panel").append(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    form.querySelector("button").disabled = true;
    try {
      const session = await api("/auth/login", {
        method: "POST",
        body: { email: email.value, password: password.value },
      });
      user = session.user;
      setCsrf(session.csrfToken);
      await render();
    } catch (e) {
      showError(form, e);
    } finally {
      form.querySelector("button").disabled = false;
    }
  };
}
async function approvals(parent) {
  const { items } = await api("/approvals?limit=100");
  parent.append(
    title(
      "Human approvals",
      "Every consequential action needs an explicit, recorded human decision.",
    ),
    el(
      "section",
      { class: "panel" },
      items.length
        ? table(
            ["Candidate", "Action", "Reason", "Status", "Review"],
            items.map((a) => [
              a.run_id
                ? el(
                    "a",
                    { href: "#runs/" + a.run_id },
                    a.original_name || "View result",
                  )
                : (a.original_name || "Candidate") + " (ranking deleted)",
              a.action,
              a.reason,
              badge(a.status),
              a.status === "pending" &&
              ["reviewer", "administrator"].includes(user.role)
                ? el(
                    "div",
                    { class: "actions" },
                    ...["approve", "decline"].map((decision) =>
                      button(
                        decision,
                        () => {
                          const reason = el("textarea", {
                              required: true,
                              minLength: 5,
                            }),
                            form = el(
                              "form",
                              {},
                              field("Record your review reason", reason),
                              el(
                                "button",
                                { type: "submit" },
                                `Confirm ${decision}`,
                              ),
                            );
                          form.onsubmit = async (e) => {
                            e.preventDefault();
                            try {
                              await api(`/approvals/${a.id}/${decision}`, {
                                method: "POST",
                                body: { reason: reason.value },
                              });
                              document.querySelector("dialog").close();
                              notify("Review recorded in audit log");
                              await render();
                            } catch (error) {
                              showError(form, error);
                            }
                          };
                          dialog("Review decision", form);
                        },
                        decision === "decline",
                      ),
                    ),
                  )
                : (a.review_reason ?? "Awaiting reviewer"),
            ]),
          )
        : empty(
            "No decisions waiting",
            "Propose a decision from a ranked candidate to begin review.",
          ),
    ),
  );
}
async function models(parent) {
  const { items } = await api("/models");
  parent.append(
    title(
      "Model registry",
      "Know which models participate and what remains unverified.",
    ),
    ...items.map((m) =>
      el(
        "section",
        { class: "panel" },
        el(
          "div",
          { class: "panel-header" },
          el("h2", {}, m.name),
          badge(m.availability),
        ),
        el(
          "p",
          { class: "muted" },
          `${m.task} \u00b7 ${m.runtime} \u00b7 ${m.version}`,
        ),
        el("p", {}, m.limitations),
        el("small", {}, [m.training, m.license, m.owner].join(" · ")),
        el(
          "p",
          { class: "muted" },
          `p95 · ${m.measured_latency_ms == null ? "Not measured" : m.measured_latency_ms + " ms (" + m.measurement + ")"} · ${m.cost}`,
        ),
      ),
    ),
  );
}
async function privacy(parent) {
  parent.append(
    title(
      "Audit & privacy",
      "Review recorded actions and track candidate erasure.",
    ),
  );
  const [audit, tasks] = await Promise.all([
    api("/audit-logs?limit=100"),
    api("/privacy/tasks"),
  ]);
  const days = el("input", {
    type: "number",
    min: 1,
    max: 3650,
    value: tasks.days ?? "",
    required: true,
  });
  const policy = el(
    "section",
    { class: "panel" },
    el("h2", {}, "Resume retention"),
    el(
      "p",
      {},
      tasks.days
        ? "Automatically erase files and linked rankings after " +
            tasks.days +
            " days."
        : "Automatic erasure is off.",
    ),
    el(
      "small",
      {},
      "Temporary search indexes awaiting cleanup · " + tasks.pending,
    ),
  );
  if (tasks.can_edit) {
    const form = el(
      "form",
      {},
      field("Keep resumes for this many days", days),
      el("button", { type: "submit" }, "Save retention policy"),
    );
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (
        !confirm(
          "This will permanently erase older resumes and linked rankings at the next hourly check. Continue?",
        )
      )
        return;
      try {
        await api("/privacy/retention", {
          method: "PUT",
          body: { days: Number(days.value) },
        });
        await render();
      } catch (error) {
        notify(error.message);
      }
    };
    policy.append(form);
  }
  parent.append(policy);
  parent.append(
    el(
      "section",
      { class: "panel" },
      el("h2", {}, "Erasure requests"),
      tasks.items.length
        ? table(
            ["Candidate", "Status", "Attempts", "Error"],
            tasks.items.map((t) => [
              t.entity_id.slice(0, 8),
              badge(t.status),
              t.attempts,
              t.error_code ?? "\u2014",
            ]),
          )
        : empty(
            "No erasure requests",
            "Candidate erasure is available from Resumes.",
          ),
    ),
    el(
      "section",
      { class: "panel" },
      el("h2", {}, "Audit trail"),
      table(
        ["Event", "Entity", "When"],
        audit.items.map((a) => [
          a.action,
          a.entity_id?.slice(0, 8) ?? "Session",
          date(a.created_at),
        ]),
      ),
    ),
  );
}
async function render() {
  if (!user) {
    login();
    return;
  }
  const generation = ++renderId;
  navigation();
  const [page = "dashboard", id] = location.hash.slice(1).split("/");
  document.querySelector("#page-name").textContent =
    links.find((l) => l[0] === page)?.[1] ?? "Overview";
  main.replaceChildren(
    el("div", { class: "loading", role: "status" }, "Loading workspace..."),
  );
  const content = el("div");
  try {
    const canDelete = user.role !== "reviewer";
    if (page === "jobs") await jobs(content, render, canDelete);
    else if (page === "resumes") await resumes(content, render, canDelete);
    else if (page === "runs") await runs(content, render, id, canDelete);
    else if (page === "approvals") await approvals(content);
    else if (page === "models") await models(content);
    else if (page === "privacy") await privacy(content);
    else if (page === "evaluation") await evaluation(content);
    else await dashboard(content, id, user.role, render);
    if (generation === renderId) main.replaceChildren(content);
  } catch (error) {
    if (error.status === 401) {
      user = null;
      login();
    } else if (generation === renderId) {
      main.replaceChildren();
      showError(main, error);
      main.append(button("Try again", render, true));
    }
  }
}
window.addEventListener("hashchange", render);
try {
  const session = await api("/auth/me");
  user = session.user;
  setCsrf(session.csrfToken);
  await render();
} catch {
  login();
}
setInterval(() => {
  if (
    user &&
    main.querySelector("[data-poll-run]") &&
    !document.querySelector("dialog[open]") &&
    !document.hidden
  )
    render();
}, 2000);
