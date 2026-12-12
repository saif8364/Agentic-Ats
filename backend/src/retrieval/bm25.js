export function tokenize(text) {
  return (
    text
      .normalize("NFKC")
      .toLowerCase()
      .replace(/node\.?js/g, "nodejs")
      .replace(/postgres(?:ql)?/g, "postgresql")
      .match(/[\p{L}\p{N}]+(?:[+#]+)?/gu) ?? []
  );
}
export class BM25 {
  constructor(documents, { k1 = 1.2, b = 0.75 } = {}) {
    if (
      !Number.isFinite(k1) ||
      k1 <= 0 ||
      !Number.isFinite(b) ||
      b < 0 ||
      b > 1
    )
      throw new Error("Invalid BM25 parameters");
    if (new Set(documents.map((d) => d.id)).size !== documents.length)
      throw new Error("Duplicate document IDs");
    this.k1 = k1;
    this.b = b;
    this.df = new Map();
    this.documents = documents.map((d) => {
      const tokens = tokenize(d.text),
        tf = new Map();
      for (const term of tokens) tf.set(term, (tf.get(term) ?? 0) + 1);
      for (const term of tf.keys())
        this.df.set(term, (this.df.get(term) ?? 0) + 1);
      return { id: d.id, length: tokens.length, tf };
    });
    this.averageLength =
      this.documents.reduce((s, d) => s + d.length, 0) /
      (documents.length || 1);
  }
  search(query, limit = 50) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error("Invalid limit");
    const terms = [...new Set(tokenize(query))],
      n = this.documents.length;
    return this.documents
      .map((d) => {
        let score = 0;
        for (const term of terms) {
          const tf = d.tf.get(term) ?? 0;
          if (!tf) continue;
          const df = this.df.get(term);
          const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
          score +=
            (idf * tf * (this.k1 + 1)) /
            (tf +
              this.k1 *
                (1 - this.b + (this.b * d.length) / (this.averageLength || 1)));
        }
        return { id: d.id, score };
      })
      .filter((d) => d.score > 0)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, limit)
      .map((d, i) => ({ ...d, rank: i + 1 }));
  }
}
