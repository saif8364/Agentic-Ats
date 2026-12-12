import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { ChromaStore } from "../backend/src/retrieval/vector-store/chroma.js";
const store = new ChromaStore({
  CHROMA_URL: process.env.CHROMA_URL ?? "http://127.0.0.1:8000",
  EMBEDDING_DIMENSIONS: 3,
});
if (process.argv.includes("--prepare")) {
  const name = `persistence_${randomUUID().replaceAll("-", "")}`;
  await store.upsert(name, [
    {
      id: "sentinel",
      vector: [1, 0, 0],
      metadata: {
        workspace_id: "test",
        candidate_id: "sentinel",
        resume_id: "sentinel",
        chunk_id: "one",
      },
    },
  ]);
  await writeFile("storage/chroma-persistence.json", JSON.stringify({ name }));
  console.log("Persistence sentinel written");
} else {
  const { name } = JSON.parse(
    await readFile("storage/chroma-persistence.json", "utf8"),
  );
  const results = await store.search(name, [1, 0, 0], "test");
  if (results[0]?.id !== "sentinel")
    throw new Error("Persistence verification failed");
  await store.client.deleteCollection({ name });
  console.log("Chroma restart persistence verified");
}
