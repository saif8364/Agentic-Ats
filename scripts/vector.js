import { randomUUID } from "node:crypto";
import { readConfig } from "../backend/src/config/env.js";
import { createPool, transaction } from "../backend/src/config/db.js";
import { ChromaStore } from "../backend/src/retrieval/vector-store/chroma.js";
import { createEmbedder } from "../backend/src/models/local.js";
import { activeIndex, indexResume } from "../backend/src/services/indexing.js";
const config = readConfig(),
  pool = createPool(config.DATABASE_URL),
  store = new ChromaStore(config),
  embed = createEmbedder(config),
  rebuild = process.argv.includes("--rebuild");
try {
  for (const workspace of (await pool.query("SELECT id FROM workspaces"))
    .rows) {
    const lock = await pool.connect();
    try {
      await lock.query("SELECT pg_advisory_lock(hashtext($1))", [workspace.id]);
      if (!rebuild) {
        await activeIndex(pool, store, config, workspace.id);
        console.log("Index initialized:", workspace.id);
        continue;
      }
      const { rows: resumes } = await pool.query(
        "SELECT r.* FROM resumes r JOIN candidates c ON c.id=r.candidate_id WHERE r.workspace_id=$1 AND r.status='ready' AND c.deleted_at IS NULL",
        [workspace.id],
      );
      const id = randomUUID(),
        name = `${config.CHROMA_COLLECTION_PREFIX}_${id.replaceAll("-", "")}`;
      await store.collection(name);
      // Build through a scoped database adapter so activeIndex resolves the unpublished index while normal readers retain the old one.
      const index = {
        id,
        workspace_id: workspace.id,
        collection_name: name,
        model_id: config.EMBEDDING_MODEL,
        dimensions: config.EMBEDDING_DIMENSIONS,
      };
      await pool.query(
        "INSERT INTO index_versions(id,workspace_id,collection_name,model_id,dimensions) VALUES($1,$2,$3,$4,$5)",
        [
          id,
          workspace.id,
          name,
          config.EMBEDDING_MODEL,
          config.EMBEDDING_DIMENSIONS,
        ],
      );
      const scoped = {
        query: (sql, args) =>
          sql.startsWith("SELECT * FROM index_versions")
            ? Promise.resolve({ rows: [index] })
            : pool.query(sql, args),
      };
      for (const resume of resumes)
        await indexResume(scoped, store, embed, config, resume);
      const {
        rows: [expected],
      } = await pool.query(
        "SELECT count(*)::int AS count FROM vector_refs WHERE index_id=$1",
        [id],
      );
      if ((await (await store.collection(name)).count()) !== expected.count)
        throw new Error("INDEX_COUNT_MISMATCH");
      await transaction(pool, async (db) => {
        await db.query(
          "UPDATE index_versions SET active=false WHERE workspace_id=$1",
          [workspace.id],
        );
        await db.query("UPDATE index_versions SET active=true WHERE id=$1", [
          id,
        ]);
      });
      console.log("Validated and published index:", id);
    } finally {
      await lock.query("SELECT pg_advisory_unlock(hashtext($1))", [
        workspace.id,
      ]);
      lock.release();
    }
  }
} finally {
  await pool.end();
}
