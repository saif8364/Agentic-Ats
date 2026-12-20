import { deleteButton } from "../cleanup.js";
import { api } from "../api.js";
import {
  el,
  title,
  table,
  badge,
  empty,
  button,
  field,
  dialog,
  notify,
  showError,
} from "../ui.js";
const weightDefaults = {
  required: 35,
  experience: 25,
  preferred: 15,
  semantic: 15,
  qualifications: 10,
};
export function editJob(job, reload) {
  const form = el("form"),
    name = el("input", {
      required: true,
      value: job?.title ?? "",
      maxLength: 200,
    }),
    description = el("textarea", {
      required: true,
      minLength: 20,
      value: job?.description ?? "",
    });
  const required = el("input", {
      value: job?.requirements.required?.join(", ") ?? "",
    }),
    preferred = el("input", {
      value: job?.requirements.preferred?.join(", ") ?? "",
    }),
    years = el("input", {
      type: "number",
      min: 0,
      max: 60,
      value: job?.requirements.experience ?? 0,
    }),
    qualifications = el("input", {
      value: job?.requirements.qualifications?.join(", ") ?? "",
    }),
    reviewed = el("input", {
      type: "checkbox",
      checked: job?.reviewed ?? false,
    });
  const certifications = el("input", {
    value: job?.requirements.certifications?.join(", ") ?? "",
  });
  const responsibilities = el("textarea", {
    value: job?.requirements.responsibilities?.join("\n") ?? "",
  });
  const weights = Object.fromEntries(
    Object.entries(job?.weights ?? weightDefaults).map(([key, value]) => [
      key,
      el("input", { type: "number", min: 0, max: 100, required: true, value }),
    ]),
  );
  form.append(
    field("Job title", name),
    field("Job description", description),
    el(
      "div",
      { class: "form-grid" },
      field("Required skills · comma separated", required),
      field("Preferred skills · comma separated", preferred),
      field("Minimum relevant experience · years", years),
      field("Qualifications · comma separated", qualifications),
    ),
    el("h3", {}, "Scoring weights · must total 100%"),
    el(
      "div",
      { class: "weights" },
      Object.entries(weights).map(([key, input]) => field(key, input)),
    ),
    el(
      "label",
      { class: "checkbox" },
      reviewed,
      "I reviewed these requirements and removed irrelevant or discriminatory criteria.",
    ),
    el(
      "p",
      { class: "muted" },
      "Scores reflect documented evidence. They are not probabilities of hiring success.",
    ),
    el("button", { type: "submit" }, job ? "Save changes" : "Create job"),
  );
  const extra = el(
    "div",
    { class: "form-grid" },
    field("Certifications (comma separated)", certifications),
    field("Responsibilities (one per line)", responsibilities),
  );
  const advanced = el(
    "details",
    { class: "advanced" },
    el("summary", {}, "More requirements & scoring weights"),
    extra,
    form.querySelector("h3"),
    form.querySelector(".weights"),
  );
  form.querySelector(".checkbox").before(advanced);
  description.placeholder =
    "Describe the role, responsibilities and skills you need.";
  required.placeholder = "e.g. Excel, SQL";
  preferred.placeholder = "Optional";
  const suggest = button(
    "Find skills in description",
    async () => {
      if (!description.reportValidity()) return;
      if (
        (required.value || preferred.value || Number(years.value)) &&
        !confirm("Replace the skill and experience fields with a draft?")
      )
        return;
      suggest.disabled = true;
      try {
        const draft = await api("/criteria/draft", {
          method: "POST",
          body: { description: description.value },
        });
        required.value = draft.required.join(", ");
        preferred.value = draft.preferred.join(", ");
        years.value = draft.experience;
        reviewed.checked = false;
        feedback.textContent =
          draft.required.length || draft.preferred.length
            ? "Check these suggestions before saving."
            : "No known skills found. Enter the required skills below.";
        required.focus();
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        suggest.disabled = false;
      }
    },
    true,
  );
  const feedback = el("small", { role: "status" });
  description
    .closest("label")
    .after(el("div", { class: "actions" }, suggest, feedback));

  if (job?.extraction_model)
    form.prepend(
      el(
        "div",
        { class: "callout" },
        "Draft from " + job.extraction_model,
        ...job.requirements.ambiguous.map((text) => el("p", {}, text)),
      ),
    );
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    const list = (input) =>
      input.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    try {
      const saved = await api(job ? `/jobs/${job.id}` : "/jobs", {
        method: job ? "PATCH" : "POST",
        body: {
          title: name.value,
          description: description.value,
          requirements: {
            ...job?.requirements,
            required: list(required),
            preferred: list(preferred),
            experience: Number(years.value),
            qualifications: list(qualifications),
            certifications: list(certifications),
            responsibilities: responsibilities.value
              .split(/\n/)
              .map((s) => s.trim())
              .filter(Boolean),
          },
          weights: Object.fromEntries(
            Object.entries(weights).map(([k, v]) => [k, Number(v.value)]),
          ),
          reviewed: reviewed.checked,
          ...(job ? { version: job.version } : {}),
        },
      });
      document.querySelector("dialog").close();
      notify("Job saved");
      await reload(saved);
    } catch (error) {
      showError(form, error);
    } finally {
      submit.disabled = false;
    }
  };
  dialog(job ? "Edit job" : "Create a job", form);
}
export async function jobs(main, reload, canDelete) {
  const { items } = await api("/jobs?limit=100");
  main.append(
    title(
      "Your roles",
      "Set clear criteria before reviewing candidates.",
      canDelete ? button("+ Create a job", () => editJob(null, reload)) : null,
    ),
    el(
      "section",
      { class: "panel" },
      items.length
        ? table(
            ["Role", "Requirements", "Status", "Actions"],
            items.map((j) => [
              j.title,
              j.requirements.required?.join(", ") || "Not defined",
              badge(
                j.archived ? "archived" : j.reviewed ? "reviewed" : "pending",
              ),
              !canDelete
                ? "Read only"
                : el(
                    "div",
                    { class: "actions" },
                    j.extraction_status === "queued"
                      ? button("Check extraction", reload, true)
                      : button("Edit", () => editJob(j, reload), true),
                    !j.archived && j.extraction_status !== "queued"
                      ? button(
                          "Extract requirements",
                          async (event) => {
                            if (
                              !confirm(
                                "Replace the current requirements with a draft from the saved description? You will need to review it before ranking.",
                              )
                            )
                              return;
                            event.currentTarget.disabled = true;
                            try {
                              await api("/jobs/" + j.id + "/extract", {
                                method: "POST",
                                body: { version: j.version },
                              });
                              for (let i = 0; i < 30; i++) {
                                await new Promise((resolve) =>
                                  setTimeout(resolve, 1000),
                                );
                                const fresh = await api("/jobs/" + j.id);
                                if (location.hash !== "#jobs") return;
                                if (fresh.extraction_status === "queued")
                                  continue;
                                await reload();
                                if (fresh.extraction_status === "completed")
                                  editJob(fresh, reload);
                                else
                                  notify(
                                    "Extraction " +
                                      fresh.extraction_status +
                                      ". Review the saved description and retry.",
                                  );
                                return;
                              }
                              notify(
                                "Extraction still queued. Check the worker and refresh.",
                              );
                              await reload();
                            } catch (error) {
                              notify(error.message);
                              await reload();
                            }
                          },
                          true,
                        )
                      : null,
                    !j.archived
                      ? button("Run ranking", () => {
                          location.hash = "dashboard/" + j.id;
                        })
                      : null,
                    !j.archived
                      ? button(
                          "Archive",
                          async () => {
                            try {
                              await api(`/jobs/${j.id}`, { method: "DELETE" });
                              await reload();
                            } catch (e) {
                              notify(e.message);
                            }
                          },
                          true,
                        )
                      : null,
                    canDelete ? deleteButton("jobs", j, reload) : null,
                  ),
            ]),
          )
        : empty(
            "No jobs yet",
            "Create a role to define what relevant experience looks like.",
          ),
    ),
  );
}
