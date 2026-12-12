import { Document, Paragraph, Packer, TextRun } from "docx";
const labels = {
  required: "Required skills",
  preferred: "Preferred skills",
  experience: "Experience",
  semantic: "Role relevance",
  qualifications: "Qualifications and certifications",
};
export async function report(job, item, filename, created) {
  const children = [];
  const line = (text, heading = false) =>
    children.push(
      new Paragraph({
        spacing: { before: heading ? 230 : 0, after: 110 },
        children: [
          new TextRun({
            text: String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ""),
            bold: heading,
            color: heading ? "205642" : "26332E",
            size: heading ? 28 : 22,
          }),
        ],
      }),
    );
  line(job.title, true);
  line(filename + "  |  " + new Date(created).toISOString().slice(0, 10));
  line(
    "Rank " +
      item.rank +
      "  |  Match score " +
      item.score.toFixed(2) +
      " / 100",
    true,
  );
  const req = job.requirements;
  const found = req.required.filter(
    (skill) => !item.missing_must_have.includes(skill),
  );
  line(
    "Required skills with evidence: " + (found.join(", ") || "None identified"),
  );
  line(
    "Required skills to verify: " +
      (item.missing_must_have.join(", ") || "None identified"),
  );
  if (item.missing.length)
    line("All requirements without matching text: " + item.missing.join(", "));
  if (req.experience)
    line(
      "Experience requested: " +
        req.experience +
        " years. Only explicit experience statements count.",
    );
  line("How the score was calculated", true);
  line(
    "Each match percentage is multiplied by its weight. The total is calculated before rounding.",
  );
  for (const [key, value] of Object.entries(item.scores)) {
    const weight = item.weights[key];
    line(
      labels[key] +
        ": " +
        (value * 100).toFixed(1) +
        "% match, " +
        weight +
        "% weight = " +
        (weight * value).toFixed(2) +
        " points.",
    );
  }
  line(
    "Role relevance uses the strongest matching passage. Missing or unspecified criteria receive zero points. A missing match may mean the resume uses different words.",
  );
  line("Resume evidence", true);
  if (!item.evidence.length) line("No supporting text was recorded.");
  for (const span of item.evidence) {
    const ref = span.page
      ? "Page " + span.page
      : span.paragraph
        ? "Paragraph " + span.paragraph
        : span.section_id;
    line(
      (labels[span.criterion] ?? span.criterion) +
        " — " +
        ref +
        " · " +
        span.model_id,
      true,
    );
    line(span.text);
  }
  line("Human review", true);
  line(item.uncertainty);
  if (item.flags?.length)
    line(
      "Review flags: " +
        item.flags.map((f) => f.replaceAll("_", " ")).join(", "),
    );
  line(
    "Scoring version: " +
      item.ranking_version +
      " · " +
      item.model_ids.join(", "),
  );
  return Packer.toBuffer(
    new Document({ creator: "Meridian", sections: [{ children }] }),
  );
}
