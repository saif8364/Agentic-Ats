import { createHash } from "node:crypto";
import { z } from "zod";
import { transaction } from "../config/db.js";
import { notFound, HttpError } from "../middleware/errors.js";

const ids = z.array(z.string().uuid().toLowerCase()).max(1000).default([]);
export const selection = z
  .object({ jobs: ids, runs: ids, candidates: ids })
  .strict();
export const confirmation = selection.extend({
  token: z.string().regex(/^[a-f0-9]{64}$/),
});

export function cleanup(pool, user, input, preview = false) {
  const { jobs, runs, candidates, token } = input;
  const ws = user.workspace_id;
  if (!jobs.length && !runs.length && !candidates.length)
    throw new HttpError(400, "EMPTY_SELECTION", "Select at least one item.");
  return transaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [ws]);
    const query = async (sql, ...args) =>
      (await db.query(sql, [ws, ...args])).rows;
    const roles = await query(
      "SELECT id,version FROM jobs WHERE workspace_id=$1 AND id=ANY($2) ORDER BY id FOR UPDATE",
      jobs,
    );
    const people = await query(
      "SELECT id FROM candidates WHERE workspace_id=$1 AND id=ANY($2) AND deleted_at IS NULL ORDER BY id FOR UPDATE",
      candidates,
    );
    if (roles.length !== jobs.length || people.length !== candidates.length)
      throw notFound();
    const files = await query(
      "SELECT id FROM resumes WHERE workspace_id=$1 AND candidate_id=ANY($2) AND status!='deleted' ORDER BY id FOR UPDATE",
      candidates,
    );
    const fileIds = files.map((f) => f.id);
    // Older runs without a selection could have checkpointed the entire corpus.
    const rankings = await query(
      `SELECT id, id=ANY($2) AS selected, resume_ids IS NULL AS unscoped
 FROM workflow_runs WHERE workspace_id=$1 AND (id=ANY($2) OR job_id=ANY($3)
 OR (cardinality($4::uuid[])>0 AND (resume_ids IS NULL OR resume_ids && $4)))
 ORDER BY id FOR UPDATE`,
      runs,
      jobs,
      fileIds,
    );
    if (rankings.filter((r) => r.selected).length !== runs.length)
      throw notFound();
    const runIds = rankings.map((r) => r.id);
    const approvals = await query(
      "SELECT id,status FROM approvals WHERE workspace_id=$1 AND run_id=ANY($2) ORDER BY id FOR UPDATE",
      runIds,
    );
    const digest = createHash("sha256")
      .update(
        JSON.stringify([
          ws,
          user.id,
          roles,
          people,
          files,
          rankings,
          approvals,
        ]),
      )
      .digest("hex");
    const counts = {
      jobs: roles.length,
      runs: runIds.length,
      resumes: files.length,
      pending: approvals.filter((a) => a.status === "pending").length,
      unscoped: fileIds.length ? rankings.filter((r) => r.unscoped).length : 0,
    };
    if (preview) return { ...counts, token: digest };
    if (token && token !== digest)
      throw new HttpError(
        409,
        "CLEANUP_CHANGED",
        "The selection changed. Review it again before deleting.",
      );
    const record = async (action, list) => {
      if (list.length)
        await query(
          "INSERT INTO audit_logs(workspace_id,actor_id,action,entity_id) SELECT $1,$2,$3,unnest($4::uuid[])",
          user.id,
          action,
          list,
        );
    };
    if (runIds.length) {
      // PostgresSaver threads use globally unique run IDs. Purge within this transaction.
      for (const table of [
        "checkpoint_writes",
        "checkpoint_blobs",
        "checkpoints",
      ]) {
        const {
          rows: [{ present }],
        } = await db.query("SELECT to_regclass($1) IS NOT NULL AS present", [
          table,
        ]);
        if (present)
          await db.query(
            `DELETE FROM ${table} WHERE thread_id=ANY($1::text[])`,
            [runIds],
          );
      }
      const withdrawn = await query(
        "DELETE FROM approvals WHERE workspace_id=$1 AND run_id=ANY($2) AND status='pending' RETURNING id",
        runIds,
      );
      await record(
        "approval.withdrawn",
        withdrawn.map((a) => a.id),
      );
      await query(
        "UPDATE approvals SET deleted_run_id=run_id,run_id=NULL WHERE workspace_id=$1 AND run_id=ANY($2)",
        runIds,
      );
      await query(
        "DELETE FROM workflow_runs WHERE workspace_id=$1 AND id=ANY($2)",
        runIds,
      );
      await record("run.deleted", runIds);
    }
    await query(
      `DELETE FROM tasks WHERE workspace_id=$1 AND ((kind='run' AND entity_id=ANY($2)) OR (kind='extract_job' AND entity_id=ANY($3)) OR (kind IN ('ingest','index') AND entity_id=ANY($4)))`,
      runIds,
      jobs,
      fileIds,
    );
    if (jobs.length) {
      await query(
        "DELETE FROM jobs WHERE workspace_id=$1 AND id=ANY($2)",
        jobs,
      );
      await record("job.deleted", jobs);
    }
    if (candidates.length) {
      await query(
        "UPDATE candidates SET deleted_at=now(),label='Erased candidate' WHERE workspace_id=$1 AND id=ANY($2)",
        candidates,
      );
      await query(
        "UPDATE resumes SET status='deleted',original_name=NULL,document=NULL WHERE workspace_id=$1 AND candidate_id=ANY($2)",
        candidates,
      );
      await query(
        "UPDATE approvals SET reason='Erased candidate data',review_reason=CASE WHEN review_reason IS NOT NULL THEN 'Erased candidate data' END WHERE workspace_id=$1 AND candidate_id=ANY($2)",
        candidates,
      );
      await query(
        "INSERT INTO tasks(workspace_id,kind,entity_id) SELECT $1,'erase',unnest($2::uuid[])",
        candidates,
      );
      await record("candidate.erasure_requested", candidates);
    }
    return counts;
  });
}
