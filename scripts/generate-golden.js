import { PDFDocument, StandardFonts } from "pdf-lib";
import { Document, Packer, Paragraph } from "docx";
import { createCanvas } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
const roles = [
  {
    title: "Backend engineer",
    skills: ["Node.js", "JavaScript", "PostgreSQL", "Express"],
    work: "Built service APIs and optimized database queries.",
  },
  {
    title: "Data analyst",
    skills: ["Python", "SQL"],
    work: "Analyzed operations data and created forecasting reports.",
  },
  {
    title: "Frontend developer",
    skills: ["JavaScript", "HTML", "CSS", "React"],
    work: "Built accessible interfaces and reusable components.",
  },
  {
    title: "Java engineer",
    skills: ["Java", "SQL", "Git"],
    work: "Implemented transactional services and tested integrations.",
  },
  {
    title: "Cloud engineer",
    skills: ["Python", "AWS", "Git"],
    work: "Maintained deployments and automated service monitoring.",
  },
];
await mkdir("evaluation/golden-set/documents", { recursive: true });
const manifest = [];
for (let i = 0; i < 50; i++) {
  const role = roles[i % roles.length],
    id = `synthetic-${String(i + 1).padStart(3, "0")}`,
    scanned = i >= 45,
    format = i % 2 === 0 || scanned ? "pdf" : "docx";
  const lines = [
    `Name: Synthetic Candidate ${i + 1}`,
    role.title,
    "Skills",
    role.skills.join(", "),
    "Experience",
    `${2 + (i % 8)} years of professional experience`,
    role.work,
    "Education",
    "Bachelor of Science in Computer Science",
    "Projects",
    "Delivered documented and tested software projects.",
  ];
  let bytes;
  if (format === "docx")
    bytes = await Packer.toBuffer(
      new Document({
        sections: [{ children: lines.map((text) => new Paragraph(text)) }],
      }),
    );
  else {
    const pdf = await PDFDocument.create(),
      page = pdf.addPage([612, 792]);
    if (scanned) {
      const canvas = createCanvas(1224, 1584),
        ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1224, 1584);
      ctx.fillStyle = "black";
      ctx.font = "28px Arial";
      lines.forEach((line, j) => ctx.fillText(line, 70, 100 + j * 65));
      const image = await pdf.embedPng(canvas.toBuffer("image/png"));
      page.drawImage(image, { x: 0, y: 0, width: 612, height: 792 });
    } else {
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      lines.forEach((text, j) =>
        page.drawText(text, { x: 40, y: 740 - j * 30, size: 13, font }),
      );
    }
    bytes = await pdf.save();
  }
  const file = `evaluation/golden-set/documents/${id}.${format}`;
  await writeFile(file, bytes);
  manifest.push({
    id,
    file,
    format,
    scanned,
    expected_skills: role.skills.map((s) =>
      s.toLowerCase().replace("node.js", "nodejs"),
    ),
    role: role.title,
    provenance: "synthetic-template-development",
    split: i % 5 === 0 ? "held-out-template" : "development",
  });
}
await writeFile(
  "evaluation/golden-set/manifest.json",
  JSON.stringify(manifest, null, 2),
);
console.log(
  "Generated 50 synthetic documents: PDF, DOCX, and five scanned PDFs. Not human evaluation evidence.",
);
