export function inspectContent(text) {
  const flags = [];
  if (
    /ignore (all |previous |prior )*instructions|system prompt|bypass.{0,30}approval|give me.{0,20}(score|rank)|<\|(?:system|assistant)/i.test(
      text,
    )
  )
    flags.push("possible_prompt_injection");
  if (
    /\b(age|gender|religion|marital status|race|ethnicity|nationality|disability)\s*[:=]|\b(male|female) only\b|\bunder \d{2}\b/i.test(
      text,
    )
  )
    flags.push("sensitive_criteria_review");
  return flags;
}

// Preserve source offsets while excluding whole personal and instruction lines.
export function safePassages(text) {
  const passages = [];
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    const line = match[0];
    if (
      /^\s*(name|email|phone|address|date of birth|dob|age|gender|religion|marital status|race|ethnicity|nationality|disability)\s*[:=]/i.test(
        line,
      ) ||
      inspectContent(line).length ||
      /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(line) ||
      /\+?\d[\d ()-]{8,}\d/.test(line)
    )
      continue;
    const previous = passages.at(-1);
    if (previous && !text.slice(previous.end, match.index).trim()) {
      previous.end = match.index + line.length;
      previous.text = text.slice(previous.start, previous.end);
    } else
      passages.push({
        text: line,
        start: match.index,
        end: match.index + line.length,
      });
  }
  return passages;
}
export function redact(text) {
  return safePassages(text)
    .map((p) => p.text)
    .join("\n");
}
export function rankingRequirements(requirements) {
  return { ...requirements, ambiguous: [] };
}
