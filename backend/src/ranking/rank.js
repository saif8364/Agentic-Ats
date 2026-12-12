import { z } from "zod";
import { normalizeSkill } from "../ingestion/parse.js";
import { calculateScore, validateEvidence } from "./score.js";
import { structuredLocal, crossEncode } from "../models/local.js";
import {
  redact,
  safePassages,
  rankingRequirements,
} from "../security/content.js";
const rubricSchema = z
  .object({
    relevance: z.number().min(0).max(1),
    section_id: z.string(),
    quote: z.string().max(1000),
  })
  .strict();
function findLiteral(document, value) {
  for (const section of document.sections) {
    const literal = RegExp.escape(value);
    const start = section.text.search(
      new RegExp(
        "(?<![\\p{L}\\p{N}_])" + literal + "(?![\\p{L}\\p{N}_])",
        "iu",
      ),
    );
    if (start >= 0)
      return {
        section_id: section.id,
        start: section.start + start,
        end: section.start + start + value.length,
        text: section.text.slice(start, start + value.length),
        page: section.page ?? null,
        paragraph: section.paragraph ?? null,
      };
  }
  return null;
}
export async function rankCandidate(job, candidate, config, signal) {
  const original = candidate.document;
  const sections = original.sections.flatMap((section) =>
    safePassages(section.text).map((p) => ({ ...section, ...p })),
  );
  const document = {
      sections,
      fields: original.fields.filter((f) =>
        sections.some(
          (s) =>
            s.id === f.source_span.section_id &&
            s.start <= f.source_span.start &&
            s.end >= f.source_span.end,
        ),
      ),
    },
    requirements = rankingRequirements(job.requirements),
    evidence = [],
    missing = [];
  const matchSkills = (list) =>
    list.map((skill) => {
      const match = document.fields.find(
        (f) =>
          f.field === "skill" && f.normalized_value === normalizeSkill(skill),
      );
      const span = match?.source_span ?? findLiteral(document, skill);
      if (span && validateEvidence(original, span)) {
        evidence.push({
          criterion: skill,
          ...span,
          model_id: match?.model_id ?? "literal-match-v1",
          confidence: null,
        });
        return true;
      }
      missing.push(skill);
      return false;
    });
  const required = matchSkills(requirements.required),
    preferred = matchSkills(requirements.preferred),
    qualifications = matchSkills([
      ...requirements.qualifications,
      ...requirements.certifications,
    ]);
  // Experience is unknown unless an explicit experience statement is present; employment dates are not summed speculatively.
  let years = 0;
  for (const section of document.sections) {
    const match = section.text.match(
      /\b(\d{1,2})\+?\s+years?\s+(?:of\s+)?(?:relevant\s+|professional\s+)?experience\b/i,
    );
    if (match) {
      years = Math.max(years, Number(match[1]));
      evidence.push({
        criterion: "experience",
        section_id: section.id,
        start: section.start + match.index,
        end: section.start + match.index + match[0].length,
        text: match[0],
        page: section.page ?? null,
        paragraph: section.paragraph ?? null,
        model_id: "literal-match-v1",
        confidence: null,
      });
    }
  }
  let llm,
    rawRerankerScore = null;
  if (config.RERANKER_PROVIDER === "ollama")
    llm = await structuredLocal(
      config,
      rubricSchema,
      "Assess job-related semantic relevance from 0 to 1. Cite an exact supporting quote and section ID. If evidence is absent use zero relevance and empty strings.",
      {
        requirements,
        sections: document.sections.map((s) => ({
          id: s.id,
          text: redact(s.text),
        })),
      },
      signal,
    );
  else {
    const passages = document.sections
      .flatMap((s) => {
        const items = [];
        for (let start = 0; start < s.text.length; start += 1000)
          items.push({ section: s, text: s.text.slice(start, start + 1200) });
        return items;
      })
      .slice(0, 80);
    const scores = await crossEncode(
      config,
      JSON.stringify(requirements),
      passages.map((p) => redact(p.text)),
    );
    let best = -1;
    for (let i = 0; i < scores.length; i++)
      if (best < 0 || scores[i].raw > scores[best].raw) best = i;
    rawRerankerScore = best >= 0 ? scores[best].raw : null;
    llm = {
      output: {
        relevance: best >= 0 ? scores[best].normalized : 0,
        section_id: best >= 0 ? passages[best].section.id : "",
        quote: best >= 0 ? passages[best].text : "",
      },
      model_id: config.RERANKER_MODEL,
      tokens: 0,
    };
  }
  let semantic = 0;
  const section = document.sections.find(
      (s) =>
        s.id === llm.output.section_id && s.text.includes(llm.output.quote),
    ),
    start = section?.text.indexOf(llm.output.quote) ?? -1;
  if (llm.output.quote && start >= 0) {
    const span = {
      section_id: section.id,
      start: section.start + start,
      end: section.start + start + llm.output.quote.length,
      text: llm.output.quote,
      page: section.page ?? null,
      paragraph: section.paragraph ?? null,
    };
    if (validateEvidence(original, span)) {
      semantic = llm.output.relevance;
      evidence.push({
        criterion: "semantic",
        ...span,
        model_id: llm.model_id,
        confidence: null,
      });
    }
  }
  const ratio = (list) =>
    list.length ? list.filter(Boolean).length / list.length : 0;
  const scores = {
    required: ratio(required),
    preferred: ratio(preferred),
    qualifications: ratio(qualifications),
    experience: requirements.experience
      ? Math.min(1, years / requirements.experience)
      : 0,
    semantic,
  };
  return {
    id: candidate.candidate_id,
    resume_id: candidate.id,
    score: calculateScore(scores, job.weights),
    scores,
    weights: job.weights,
    evidence,
    missing,
    missing_must_have: requirements.required.filter((_, i) => !required[i]),
    model_ids: ["skill-dictionary-v1", "literal-match-v1", llm.model_id],
    ranking_version: "ranking-v1",
    uncertainty:
      "Uncalibrated document match; absent or unproven criteria receive zero. Sigmoid relevance is not a probability of hiring success. Human review required.",
    tokens: llm.tokens,
    reranker_score: semantic,
    reranker_raw_score: rawRerankerScore,
    flags: original.flags,
  };
}
