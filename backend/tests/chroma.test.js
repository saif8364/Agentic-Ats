import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { ChromaStore } from "../src/retrieval/vector-store/chroma.js";
it.skipIf(process.env.TEST_CHROMA !== "true")(
  "live Chroma explicit embeddings, isolation, idempotency and verified deletion",
  async () => {
    const store = new ChromaStore({
      CHROMA_URL: process.env.CHROMA_URL ?? "http://127.0.0.1:8000",
      EMBEDDING_DIMENSIONS: 3,
    });
    const name = `test_${randomUUID().replaceAll("-", "")}`;
    try {
      const items = [
        {
          id: "a",
          vector: [1, 0, 0],
          metadata: {
            workspace_id: "one",
            candidate_id: "alice",
            resume_id: "r1",
            chunk_id: "p1",
          },
        },
        {
          id: "b",
          vector: [0, 1, 0],
          metadata: {
            workspace_id: "two",
            candidate_id: "bob",
            resume_id: "r2",
            chunk_id: "p1",
          },
        },
      ];
      await store.upsert(name, items);
      await store.upsert(name, items);
      expect(await (await store.collection(name)).count()).toBe(2);
      const results = await store.search(name, [1, 0, 0], "one");
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe("alice");
      expect(results[0].distance).toBeCloseTo(0);
      await store.deleteByResumeId(name, "r1");
      expect(await store.search(name, [1, 0, 0], "one")).toEqual([]);
      await expect(
        store.upsert(name, [{ ...items[0], vector: [1, 0] }]),
      ).rejects.toThrow("DIMENSION");
    } finally {
      await store.client.deleteCollection({ name });
    }
  },
);
