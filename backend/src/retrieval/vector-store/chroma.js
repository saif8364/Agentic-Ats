import { ChromaClient } from "chromadb";
export class ChromaStore {
  constructor(config) {
    this.config = config;
    const url = new URL(config.CHROMA_URL);
    this.client = new ChromaClient({
      host: url.hostname,
      port: Number(url.port || 8000),
      ssl: url.protocol === "https:",
    });
  }
  validate(vectors) {
    if (
      vectors.some(
        (v) =>
          v.length !== this.config.EMBEDDING_DIMENSIONS ||
          v.some((n) => !Number.isFinite(n)),
      )
    )
      throw new Error("VECTOR_DIMENSION_MISMATCH");
  }
  async collection(name) {
    return this.client.getOrCreateCollection({
      name,
      embeddingFunction: null,
      configuration: { hnsw: { space: "cosine" } },
    });
  }
  async upsert(name, items) {
    if (!items.length) return;
    this.validate(items.map((i) => i.vector));
    const collection = await this.collection(name);
    for (let i = 0; i < items.length; i += 64) {
      const batch = items.slice(i, i + 64);
      await collection.upsert({
        ids: batch.map((x) => x.id),
        embeddings: batch.map((x) => x.vector),
        metadatas: batch.map((x) => x.metadata),
      });
    }
  }
  async search(name, vector, workspaceId, limit = 50, resumeIds = null) {
    this.validate([vector]);
    const collection = await this.collection(name),
      count = await collection.count();
    if (!count) return [];
    let n = Math.min(count, Math.max(limit * 4, 50)),
      candidates;
    do {
      const result = await collection.query({
        queryEmbeddings: [vector],
        nResults: n,
        where: resumeIds
          ? {
              $and: [
                { workspace_id: workspaceId },
                { resume_id: { $in: resumeIds } },
              ],
            }
          : { workspace_id: workspaceId },
        include: ["metadatas", "distances"],
      });
      const best = new Map();
      for (let i = 0; i < result.ids[0].length; i++) {
        const metadata = result.metadatas[0][i],
          distance = result.distances[0][i];
        if (!metadata || metadata.workspace_id !== workspaceId) continue;
        const hit = {
          id: metadata.candidate_id,
          distance,
          score: 1 - distance,
        };
        if (!best.has(hit.id) || best.get(hit.id).distance > distance)
          best.set(hit.id, hit);
      }
      candidates = [...best.values()].sort(
        (a, b) => a.distance - b.distance || a.id.localeCompare(b.id),
      );
      if (candidates.length >= limit || n >= count) break;
      n = Math.min(count, n * 2);
    } while (true);
    return candidates.slice(0, limit).map((x, i) => ({ ...x, rank: i + 1 }));
  }
  async deleteByResumeId(name, resumeId) {
    const c = await this.collection(name);
    await c.delete({ where: { resume_id: resumeId } });
    const remaining = await c.get({ where: { resume_id: resumeId }, limit: 1 });
    if (remaining.ids.length) throw new Error("VECTOR_ERASURE_UNCONFIRMED");
  }
  async healthCheck() {
    return this.client.heartbeat();
  }
  async rebuildIndex(name, items) {
    await this.upsert(name, items);
    const c = await this.collection(name);
    if ((await c.count()) !== items.length)
      throw new Error("INDEX_COUNT_MISMATCH");
    return name;
  }
}
