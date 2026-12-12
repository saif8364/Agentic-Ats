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
  date,
} from "../ui.js";
export const filename = (r) =>
  r.original_name || "resume-" + r.id.slice(0, 8) + "." + r.format;
export function uploader(onUploaded, toggleBusy = () => {}) {
  const input = el("input", {
    type: "file",
    accept: ".pdf,.docx",
    multiple: true,
    id: "resume-files",
    hidden: true,
  });
  const browse = button("Choose files", () => input.click(), true);
  const zone = el(
    "div",
    { class: "dropzone" },
    el("strong", {}, "Drop resumes here or browse files"),
    el("span", { class: "muted" }, "PDF or DOCX · up to 10 files, 10 MB each"),
    el(
      "label",
      { htmlFor: "resume-files", class: "visually-hidden" },
      "Choose resumes",
    ),
    browse,
    input,
  );
  async function upload(files) {
    if (!files.length || input.disabled) return;
    if (files.length > 10) {
      notify("Upload up to 10 files at a time");
      return;
    }
    const form = new FormData();
    for (const file of files) form.append("resumes", file);
    browse.disabled = true;
    browse.textContent = "Uploading...";
    input.disabled = true;
    toggleBusy(true);
    try {
      notify("Uploading resumes…");
      const result = await api("/resumes/upload", {
        method: "POST",
        body: form,
      });
      const failed = result.items.flatMap((r, i) =>
        r.status === "failed" ? [files[i].name] : [],
      );
      const duplicates = result.items.filter(
        (r) => r.status === "duplicate",
      ).length;
      notify(
        failed.length
          ? "Could not add: " + failed.join(", ")
          : duplicates
            ? duplicates + " already saved. Using the existing files."
            : "Resumes uploaded",
      );
      await onUploaded(result.items);
    } catch (e) {
      notify(e.message);
    } finally {
      input.value = "";
      browse.disabled = false;
      browse.textContent = "Choose files";
      input.disabled = false;
      toggleBusy(false);
    }
  }
  input.onchange = () => upload([...input.files]);
  zone.ondragover = (e) => {
    e.preventDefault();
    zone.classList.add("drag");
  };
  zone.ondragleave = () => zone.classList.remove("drag");
  zone.ondrop = (e) => {
    e.preventDefault();
    zone.classList.remove("drag");
    upload([...e.dataTransfer.files]);
  };
  return zone;
}
export async function resumes(main, reload) {
  const { items } = await api("/resumes?limit=100");
  const zone = uploader(() => reload());
  main.append(
    title(
      "Resumes",
      "Keep your original files here. Choose which ones to compare when you rank them.",
      el(
        "div",
        { class: "actions" },
        button("Refresh", reload, true),
        button("Rank resumes", () => (location.hash = "dashboard")),
      ),
    ),
    zone,
    el(
      "section",
      { class: "panel" },
      items.length
        ? table(
            ["Document", "Format", "Processing", "Uploaded", "Actions"],
            items.map((r) => [
              el(
                "a",
                {
                  class: "filename",
                  href: "/api/v1/resumes/" + r.id + "/file",
                },
                filename(r),
              ),
              r.format.toUpperCase(),
              badge(r.status),
              date(r.created_at),
              el(
                "div",
                { class: "actions" },
                button(
                  "Inspect",
                  async () => {
                    try {
                      const doc = await api(`/resumes/${r.id}`);
                      dialog(
                        "Resume evidence",
                        el(
                          "div",
                          {},
                          el("p", { class: "muted" }, `Status: ${doc.status}`),
                          ...(doc.document?.sections ?? []).map((s) =>
                            el(
                              "section",
                              { class: "evidence" },
                              el(
                                "small",
                                {},
                                `${s.page ? `Page ${s.page}` : `Paragraph ${s.paragraph}`} · ${s.method}`,
                              ),
                              el("p", {}, s.text),
                            ),
                          ),
                          el(
                            "a",
                            { href: `/api/v1/resumes/${r.id}/file` },
                            "Download original document",
                          ),
                        ),
                      );
                    } catch (e) {
                      notify(e.message);
                    }
                  },
                  true,
                ),
                r.status === "failed"
                  ? button(
                      "Retry",
                      async () => {
                        await api(`/resumes/${r.id}/retry`, {
                          method: "POST",
                          body: {},
                        });
                        await reload();
                      },
                      true,
                    )
                  : null,
                button(
                  "Erase",
                  () => {
                    const content = el(
                      "div",
                      {},
                      el(
                        "p",
                        {},
                        "Permanently erase this candidate’s documents and vectors. Existing workspace rankings will be invalidated.",
                      ),
                      button("Confirm erasure", async () => {
                        try {
                          await api(`/candidates/${r.candidate_id}`, {
                            method: "DELETE",
                          });
                          document.querySelector("dialog").close();
                          notify(
                            "Erasure queued; candidate excluded from retrieval",
                          );
                          await reload();
                        } catch (e) {
                          notify(e.message);
                        }
                      }),
                    );
                    dialog("Erase candidate data", content);
                  },
                  true,
                ),
              ),
            ]),
          )
        : empty(
            "No resumes uploaded",
            "Your documents and their processing status will appear here.",
          ),
    ),
  );
}
