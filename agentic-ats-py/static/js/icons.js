const paths = {
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  jobs: "M5 7h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V9q0-2 2-2Z M8 7V5q0-2 2-2h4q2 0 2 2v2 M3 12q9 4 18 0 M12 13v3",
  resumes:
    "M6 2.5h8l5 5V20q0 1.5-1.5 1.5h-11Q5 21.5 5 20V4q0-1.5 1-1.5Z M14 3v5h5 M9 12h6 M9 16h6",
  runs: "M3 3h7v6H3z M14 15h7v6h-7z M6.5 9v6q0 3 3 3H14 M10 6h5a3 3 0 0 1 3 3v2",
  approvals: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M8 12l2.7 2.7L16 9.4",
  models: "M12 2.5 22 8l-10 5.5L2 8Z M2 12l10 5.5L22 12 M2 16l10 5.5L22 16",
  evaluation: "M3 3v17h18 M8 15v-4 M13 15V5 M18 15V8",
  privacy: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z M9 12l2 2 4-4",
  logout: "M10 4H5q-2 0-2 2v12q0 2 2 2h5 M9 12h12 M16 7l5 5-5 5",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  close: "M5 5l14 14 M19 5 5 19",
};
export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [attr, value] of Object.entries({
    viewBox: "0 0 24 24",
    width: 19,
    height: 19,
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.75,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(attr, value);
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}
