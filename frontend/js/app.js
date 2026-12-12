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
const links = [
  ["dashboard", "â—«", "Overview"],
  ["jobs", "â–¤", "Jobs"],
  ["resumes", "â™§", "Resumes"],
  ["runs", "âŒ˜", "Agent workflows"],
  ["approvals", "âœ“", "Human approvals"],
  ["models", "â—‡", "Model registry"],
  ["evaluation", "â–¥", "Evaluation"],
  ["privacy", "âŠ™", "Audit & privacy"],
];
document.querySelector("#close-dialog").onclick = () =>
  document.querySelector("dialog").close();
function navigation() {
  document
    .querySelector("#navigation")
    .replaceChildren(
      ...links.map(([id, icon, label]) =>
        el(
          "a",
          {
            href: `#${id}`,
            class:
              (location.hash.slice(1).split("/")[0] || "dashboard") === id
                ? "active"
                : "",
          },
          el("span", { class: "nav-symbol", "aria-hidden": "true" }, icon),
          label,
        ),
      ),
    );
  document.querySelector("#account").replaceChildren(
    el("strong", {}, user.email),
    el("p", { class: "muted" }, user.role),
    button(
      "Sign out",
      async () => {
        await api("/auth/logout", { method: "POST" });
        user = null;
        setCsrf(null);
        login();
      },
      true,
    ),
  );
}
function login() {
  main.replaceChildren(
    el(
      "div",
      { class: "login" },
      el("div", { class: "eyebrow" }, "WELCOME TO MERIDIAN"),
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
              a.candidate_id.slice(0, 8),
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
          `${m.task} Â· ${m.runtime} Â· ${m.version}`,
        ),
        el("p", {}, m.limitations),
        el(
          "p",
          { class: "muted" },
          `Measured latency: ${m.measured_latency_ms ?? "Not measured"} Â· Cost: ${m.cost ?? "Not measured"}`,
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
              t.error_code ?? "â€”",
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
    links.find((l) => l[0] === page)?.[2] ?? "Overview";
  main.replaceChildren(
    el("div", { class: "loading", role: "status" }, "Loading workspaceâ€¦"),
  );
  const content = el("div");
  try {
    if (page === "jobs") await jobs(content, render);
    else if (page === "resumes") await resumes(content, render);
    else if (page === "runs") await runs(content, render, id);
    else if (page === "approvals") await approvals(content);
    else if (page === "models") await models(content);
    else if (page === "privacy") await privacy(content);
    else if (page === "evaluation") await evaluation(content);
    else await dashboard(content);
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
  if (user && location.hash.startsWith("#runs/")) render();
}, 10000);
