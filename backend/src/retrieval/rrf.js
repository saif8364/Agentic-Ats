export function reciprocalRankFusion(lists, { k = 60, limit = 50 } = {}) {
  if (!Number.isFinite(k) || k < 0 || !Number.isInteger(limit) || limit < 1)
    throw new Error("Invalid RRF parameters");
  const merged = new Map();
  for (const [source, items] of Object.entries(lists)) {
    const seen = new Set();
    let rank = 0;
    for (const item of items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      rank++;
      const result = merged.get(item.id) ?? {
        id: item.id,
        score: 0,
        sources: {},
      };
      result.score += 1 / (k + rank);
      result.sources[source] = {
        rank,
        score: item.score,
        distance: item.distance,
      };
      merged.set(item.id, result);
    }
  }
  return [...merged.values()]
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((d, i) => ({ ...d, rank: i + 1 }));
}
