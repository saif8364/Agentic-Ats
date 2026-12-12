export function metrics(ranking, qrels, { recallK = 50, ndcgK = 10 } = {}) {
  const ids = [...new Set(ranking)],
    relevant = Object.entries(qrels)
      .filter(([, g]) => g >= 2)
      .map(([id]) => id),
    set = new Set(relevant);
  const recall = relevant.length
    ? ids.slice(0, recallK).filter((id) => set.has(id)).length / relevant.length
    : 0;
  const dcg = (grades) =>
    grades.reduce((s, g, i) => s + (2 ** g - 1) / Math.log2(i + 2), 0);
  const ideal = dcg(
    Object.values(qrels)
      .sort((a, b) => b - a)
      .slice(0, ndcgK),
  );
  const ndcg = ideal
    ? dcg(ids.slice(0, ndcgK).map((id) => qrels[id] ?? 0)) / ideal
    : 0;
  const first = ids.findIndex((id) => set.has(id));
  return { recall, ndcg, mrr: first < 0 ? 0 : 1 / (first + 1) };
}
export function random(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
export function bootstrap(values, { iterations = 2000, seed = 42 } = {}) {
  if (!values.length || values.some((v) => !Number.isFinite(v)))
    throw new Error("Nonempty finite observations required");
  const rng = random(seed),
    samples = [];
  for (let i = 0; i < iterations; i++)
    samples.push(
      mean(values.map(() => values[Math.floor(rng() * values.length)])),
    );
  samples.sort((a, b) => a - b);
  return {
    mean: mean(values),
    lower: samples[Math.floor(iterations * 0.025)],
    upper: samples[Math.min(iterations - 1, Math.floor(iterations * 0.975))],
    iterations,
    seed,
  };
}
export function pairedPermutation(
  a,
  b,
  { iterations = 10000, seed = 42 } = {},
) {
  if (
    !a.length ||
    a.length !== b.length ||
    [...a, ...b].some((x) => !Number.isFinite(x))
  )
    throw new Error("Paired finite samples required");
  const differences = a.map((v, i) => b[i] - v),
    observed = Math.abs(mean(differences)),
    rng = random(seed);
  let extreme = 0;
  for (let i = 0; i < iterations; i++) {
    const trial = Math.abs(
      mean(differences.map((d) => d * (rng() < 0.5 ? -1 : 1))),
    );
    if (trial >= observed - 1e-12) extreme++;
  }
  return {
    difference: mean(differences),
    p_value: (extreme + 1) / (iterations + 1),
    iterations,
    seed,
    test: "two-sided paired sign permutation",
  };
}
export function cohenKappa(a, b) {
  if (!a.length || a.length !== b.length)
    throw new Error("Paired annotations required");
  const categories = [...new Set([...a, ...b])],
    n = a.length,
    observed = a.filter((v, i) => v === b[i]).length / n,
    expected = categories.reduce(
      (s, k) =>
        s +
        ((a.filter((v) => v === k).length / n) *
          b.filter((v) => v === k).length) /
          n,
      0,
    );
  return expected === 1 ? null : (observed - expected) / (1 - expected);
}
export function extractionMetrics(expected, actual) {
  const truth = new Set(expected),
    predicted = new Set(actual),
    tp = [...predicted].filter((v) => truth.has(v)).length,
    precision = predicted.size ? tp / predicted.size : 0,
    recall = truth.size ? tp / truth.size : 0;
  return {
    precision,
    recall,
    f1:
      precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
  };
}
