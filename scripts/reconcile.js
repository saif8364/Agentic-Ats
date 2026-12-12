import { readConfig } from "../backend/src/config/env.js";
import { createPool, transaction } from "../backend/src/config/db.js";
const config = readConfig(),
  pool = createPool(config.DATABASE_URL);
try {
  await transaction(pool, async (db) => {
    const index = await db.query(`INSERT INTO tasks(workspace_id,kind,entity_id)
 SELECT r.workspace_id,'index',r.id FROM resumes r JOIN candidates c ON c.id=r.candidate_id
 WHERE c.deleted_at IS NULL AND r.document IS NOT NULL AND r.status='ready'
 AND NOT EXISTS(SELECT 1 FROM vector_refs v JOIN index_versions i ON i.id=v.index_id WHERE v.resume_id=r.id AND i.active)
 AND NOT EXISTS(SELECT 1 FROM tasks t WHERE t.entity_id=r.id AND t.kind='index' AND t.status IN ('pending','running'))`);
    const erase = await db.query(
      "UPDATE tasks SET status='pending',attempts=0,available_at=now() WHERE kind='erase' AND status='failed'",
    );
    console.log(
      JSON.stringify({
        index_tasks_queued: index.rowCount,
        erasure_tasks_requeued: erase.rowCount,
      }),
    );
  });
} finally {
  await pool.end();
}
