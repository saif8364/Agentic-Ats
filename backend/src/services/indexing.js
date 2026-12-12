import { randomUUID, createHash } from "node:crypto";
import { redact } from "../security/content.js";
export async function activeIndex(pool, store, config, workspaceId) {
  const {
    rows: [existing],
  } = await pool.query(
    "SELECT * FROM index_versions WHERE workspace_id=$1 AND active",
    [workspaceId],
  );
  if (existing) {
    if (
      existing.model_id !== config.EMBEDDING_MODEL ||
      existing.dimensions !== config.EMBEDDING_DIMENSIONS
    )
      throw new Error("REBUILD_REQUIRED");
    return existing;
  }
  const id = randomUUID(),
    name = `${config.CHROMA_COLLECTION_PREFIX}_${id.replaceAll("-", "")}`;
  await store.collection(name);
  const {
    rows: [index],
  } = await pool.query(
    "INSERT INTO index_versions(id,workspace_id,collection_name,model_id,dimensions,active) VALUES($1,$2,$3,$4,$5,true) RETURNING *",
    [
      id,
      workspaceId,
      name,
      config.EMBEDDING_MODEL,
      config.EMBEDDING_DIMENSIONS,
    ],
  );
  return index;
}
export async function indexResume(pool, store, embed, config, resume) {
  const active = await pool.query(
    "SELECT id FROM candidates WHERE id=$1 AND workspace_id=$2 AND deleted_at IS NULL",
    [resume.candidate_id, resume.workspace_id],
  );
  if (!active.rowCount) return;
  const index = await activeIndex(pool, store, config, resume.workspace_id);
  const chunks = [];
  for (const section of resume.document.sections) {
    const safe = redact(section.text);
    for (let start = 0; start < safe.length; start += 1000) {
      const text = safe.slice(start, start + 1200);
      if (text.trim()) chunks.push({ id: `${section.id}-${start}`, text });
    }
  }
  const vectors = await embed(chunks.map((c) => c.text));
  const items = chunks.map((chunk, i) => ({
    id: createHash("sha256")
      .update(`${index.id}:${resume.id}:${chunk.id}`)
      .digest("hex"),
    vector: vectors[i],
    metadata: {
      workspace_id: resume.workspace_id,
      candidate_id: resume.candidate_id,
      resume_id: resume.id,
      chunk_id: chunk.id,
      model_version: config.EMBEDDING_MODEL,
      index_version: index.id,
    },
  }));
  await store.upsert(index.collection_name, items);
  for (const item of items)
    await pool.query(
      "INSERT INTO vector_refs(id,workspace_id,resume_id,index_id,chunk_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING",
      [
        item.id,
        resume.workspace_id,
        resume.id,
        index.id,
        item.metadata.chunk_id,
      ],
    );
  await pool.query(
    "UPDATE resumes SET status='ready',error_code=NULL WHERE id=$1 AND status!='deleted'",
    [resume.id],
  );
}
