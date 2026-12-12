import { z } from "zod";
export const criteria = [
  "required",
  "experience",
  "preferred",
  "semantic",
  "qualifications",
];
export const defaultWeights = {
  required: 35,
  experience: 25,
  preferred: 15,
  semantic: 15,
  qualifications: 10,
};
export const weightsSchema = z
  .object(
    Object.fromEntries(
      criteria.map((key) => [key, z.number().min(0).max(100)]),
    ),
  )
  .strict()
  .refine(
    (w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 100) < 1e-8,
    "Weights must sum to 100",
  );
export function calculateScore(scores, weights = defaultWeights) {
  weightsSchema.parse(weights);
  let score = 0;
  for (const key of criteria) {
    const value = scores[key];
    if (!Number.isFinite(value) || value < 0 || value > 1)
      throw new Error(`Invalid normalized score: ${key}`);
    score += weights[key] * value;
  }
  return Math.round(score * 10000) / 10000;
}
export function validateEvidence(document, span) {
  const section = document.sections.find((s) => s.id === span.section_id);
  return (
    !!section &&
    Number.isInteger(span.start) &&
    Number.isInteger(span.end) &&
    span.start >= 0 &&
    span.end > span.start &&
    span.end <= section.text.length &&
    section.text.slice(span.start, span.end) === span.text
  );
}
