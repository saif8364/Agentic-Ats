import { readFile } from "node:fs/promises";
import path from "node:path";
import mammoth from "mammoth";
import yauzl from "yauzl";
import { inspectContent } from "../security/content.js";

export const skillAliases = new Map([
  ["nodejs", "nodejs"],
  ["node.js", "nodejs"],
  ["javascript", "javascript"],
  ["postgres", "postgresql"],
  ["postgresql", "postgresql"],
  ["python", "python"],
  ["sql", "sql"],
  ["express", "express"],
  ["java", "java"],
  ["react", "react"],
  ["html", "html"],
  ["css", "css"],
  ["git", "git"],
  ["aws", "aws"],
]);
export function normalizeSkill(value) {
  const text = value.trim().toLowerCase();
  return skillAliases.get(text) ?? text;
}
export function extractFields(sections) {
  const fields = [];
  for (const section of sections)
    for (const match of section.text.matchAll(
      /\b(node\.?js|javascript|postgres(?:ql)?|python|sql|express|java|react|html|css|git|aws)\b/gi,
    )) {
      fields.push({
        field: "skill",
        value: match[0],
        normalized_value: normalizeSkill(match[0]),
        confidence: null,
        method: "exact_dictionary_match",
        model_id: "skill-dictionary-v1",
        source_span: {
          section_id: section.id,
          page: section.page ?? null,
          paragraph: section.paragraph ?? null,
          start: match.index,
          end: match.index + match[0].length,
          text: match[0],
        },
      });
    }
  return fields;
}
async function validateDocx(buffer) {
  return new Promise((resolve, reject) =>
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error) return reject(new Error("INVALID_DOCX"));
      let bytes = 0,
        entries = 0,
        document = false;
      const fail = () => {
        zip.close();
        reject(new Error("UNSAFE_DOCX"));
      };
      zip.on("error", reject);
      zip.on("entry", (entry) => {
        bytes += entry.uncompressedSize;
        entries++;
        if (
          bytes > 50 * 1024 * 1024 ||
          entries > 2000 ||
          entry.fileName.split("/").includes("..") ||
          entry.generalPurposeBitFlag & 1
        )
          return fail();
        if (entry.fileName === "word/document.xml") document = true;
        zip.readEntry();
      });
      zip.on("end", () =>
        document ? resolve() : reject(new Error("INVALID_DOCX")),
      );
      zip.readEntry();
    }),
  );
}
export async function validateFile(buffer, format) {
  if (buffer.length > 10 * 1024 * 1024 || buffer.length === 0)
    throw new Error("INVALID_FILE_SIZE");
  if (format === "pdf") {
    if (buffer.subarray(0, 5).toString() !== "%PDF-")
      throw new Error("INVALID_PDF");
  } else if (format === "docx") await validateDocx(buffer);
  else throw new Error("UNSUPPORTED_FORMAT");
}
export async function parseResume(filePath, format, config) {
  const buffer = await readFile(filePath);
  await validateFile(buffer, format);
  let sections = [];
  if (format === "docx") {
    const { value } = await mammoth.extractRawText({ buffer });
    sections = value
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text, i) => ({
        id: `paragraph-${i + 1}`,
        paragraph: i + 1,
        text,
        method: "mammoth",
        confidence: null,
      }));
  } else {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      useSystemFonts: true,
    });
    const doc = await loadingTask.promise;
    let ocr;
    try {
      if (doc.numPages > 40) throw new Error("TOO_MANY_PAGES");
      for (let number = 1; number <= doc.numPages; number++) {
        const page = await doc.getPage(number),
          content = await page.getTextContent();
        const text = content.items
          .map((i) => i.str + (i.hasEOL ? "\n" : " "))
          .join("")
          .trim();
        if (text.length >= 30)
          sections.push({
            id: `page-${number}`,
            page: number,
            text,
            method: "pdfjs",
            confidence: null,
            positions: content.items
              .filter((i) => i.str)
              .map((i) => ({
                text: i.str,
                transform: i.transform,
                width: i.width,
                height: i.height,
              })),
          });
        else {
          const { createCanvas } = await import("@napi-rs/canvas");
          const { createWorker } = await import("tesseract.js");
          ocr ??= await createWorker("eng", 1, {
            langPath: path.resolve(config.OCR_LANG_PATH),
            cachePath: path.resolve("storage/ocr"),
            gzip: true,
          });
          const viewport = page.getViewport({ scale: 1.5 });
          if (viewport.width * viewport.height > 16000000)
            throw new Error("PAGE_TOO_LARGE");
          const canvas = createCanvas(
            Math.ceil(viewport.width),
            Math.ceil(viewport.height),
          );
          await page.render({
            canvasContext: canvas.getContext("2d"),
            viewport,
          }).promise;
          const { data } = await ocr.recognize(canvas.toBuffer("image/png"));
          sections.push({
            id: `page-${number}`,
            page: number,
            text: data.text.trim(),
            method: "tesseract-eng",
            confidence: data.confidence / 100,
          });
        }
      }
    } finally {
      await ocr?.terminate();
      await loadingTask.destroy();
    }
  }
  if (!sections.some((s) => s.text.trim())) throw new Error("EMPTY_DOCUMENT");
  return {
    sections,
    fields: extractFields(sections),
    flags: inspectContent(sections.map((s) => s.text).join("\n")),
  };
}
