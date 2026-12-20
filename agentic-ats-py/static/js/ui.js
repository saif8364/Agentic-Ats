export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith("on"))
      node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "class") node.className = value;
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of children.flat())
    if (child !== undefined && child !== null)
      node.append(
        child instanceof Node ? child : document.createTextNode(String(child)),
      );
  return node;
}
export const button = (text, action, secondary = false) =>
  el(
    "button",
    { type: "button", class: secondary ? "secondary" : "", onclick: action },
    text,
  );
export const badge = (status) =>
  el(
    "span",
    { class: `badge ${status}` },
    {
      human_review: "Ready for review",
      completed: "Reviewed",
      queued: "Waiting",
      processing: "Processing",
      ready: "Ready",
      running: "Ranking",
      invalidated: "Out of date",
    }[status] ??
      status?.replaceAll("_", " ") ??
      "unknown",
  );
export const empty = (title, description) =>
  el("div", { class: "empty" }, el("strong", {}, title), description);
export function notify(message) {
  document.querySelector("#notification").textContent = message;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => {
    document.querySelector("#notification").textContent = "";
  }, 6000);
}
export function showError(parent, error) {
  parent.append(el("p", { class: "error", role: "alert" }, error.message));
}
export function dialog(title, content) {
  document.querySelector("#dialog-title").textContent = title;
  document.querySelector("#dialog-content").replaceChildren(content);
  document.querySelector("#detail-dialog").showModal();
}
export function table(headers, rows) {
  return el(
    "div",
    { class: "table-wrap" },
    el(
      "table",
      {},
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          headers.map((h) => el("th", { scope: "col" }, h)),
        ),
      ),
      el(
        "tbody",
        {},
        rows.map((row) =>
          el(
            "tr",
            {},
            row.map((cell) => el("td", {}, cell)),
          ),
        ),
      ),
    ),
  );
}
export function title(name, description, action) {
  return el(
    "div",
    { class: "page-title" },
    el("div", {}, el("h1", {}, name), el("p", { class: "intro" }, description)),
    action,
  );
}
export const field = (text, input) => el("label", {}, text, input);
export const date = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export const filename = (r) =>
  r.original_name || "resume-" + r.id.slice(0, 8) + "." + r.format;
