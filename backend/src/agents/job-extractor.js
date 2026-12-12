import { requirementsSchema } from "../routes/jobs.js";
import { extractFields } from "../ingestion/parse.js";
import { structuredLocal } from "../models/local.js";
import { inspectContent } from "../security/content.js";
export async function extractJob(description, config, signal) {
  if (config.JOB_EXTRACTOR_PROVIDER === "ollama")
    return structuredLocal(
      config,
      requirementsSchema,
      "Extract explicit job criteria. Separate required and preferred skills. Flag ambiguous requirements. Do not infer unstated qualifications. Mark discriminatory criteria as ambiguous rather than using them.",
      { description },
      signal,
    );
  const required = new Set(),
    preferred = new Set(),
    qualifications = [],
    responsibilities = [],
    certifications = [],
    ambiguous = [];
  let experience = 0;
  for (const [i, line] of description
    .split(/\n|(?<=[.!?])\s+(?=[A-Z])/)
    .entries()) {
    const skills = extractFields([{ id: `line-${i}`, text: line }]).map(
      (f) => f.value,
    );
    const target = /prefer|nice.to.have|bonus|optional/i.test(line)
      ? preferred
      : required;
    skills.forEach((skill) => target.add(skill));
    const years = line.match(/\b(\d{1,2})\+?\s*(?:years?|yrs?)\b/i);
    if (years) experience = Math.max(experience, Number(years[1]));
    if (/bachelor|master|doctorate|degree/i.test(line))
      qualifications.push(line.trim());
    if (/certif/i.test(line)) certifications.push(line.trim());
    if (
      /\b(build|design|develop|maintain|lead|analyze|implement|manage)\b/i.test(
        line,
      )
    )
      responsibilities.push(line.trim());
    if (
      /excellent|rockstar|culture.fit|young|native.speaker|energetic/i.test(
        line,
      ) ||
      inspectContent(line).length
    )
      ambiguous.push(line.trim());
  }
  return {
    output: requirementsSchema.parse({
      required: [...required],
      preferred: [...preferred].filter((s) => !required.has(s)),
      experience,
      qualifications,
      certifications,
      responsibilities,
      ambiguous: [
        ...ambiguous,
        "Dictionary extraction is incomplete; a recruiter must verify every criterion.",
      ],
    }),
    model_id: "job-rule-extractor-v1",
    tokens: 0,
  };
}
