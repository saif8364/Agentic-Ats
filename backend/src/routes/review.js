import { report } from "../services/report.js";
import { Router } from "express";
import { z } from "zod";
import { transaction } from "../config/db.js";
import { audit } from "../repositories/audit.js";
import { writer, reviewer } from "../middleware/auth.js";
import { HttpError, notFound } from "../middleware/errors.js";
import { uuid, pagination } from "./jobs.js";
export function reviewRoutes(pool) {
  const router = Router();
  router.get("/runs", async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);
    res.json({
      items: (
        await pool.query(
          "SELECT id,job_id,job_snapshot->>'title' AS job_title,status,stage,error_code,attempts,created_at FROM workflow_runs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
          [req.user.workspace_id, limit, offset],
        )
      ).rows,
    });
  });
  router.get("/runs/:id", async (req, res) => {
    const {
      rows: [run],
    } = await pool.query(
      "SELECT id,job_id,job_snapshot->>'title' AS job_title,status,stage,error_code,attempts,created_at,updated_at FROM workflow_runs WHERE id=$1 AND workspace_id=$2",
      [uuid.parse(req.params.id), req.user.workspace_id],
    );
    if (!run) throw notFound();
    res.json(run);
  });
  router.get("/runs/:id/traces", async (req, res) => {
    const run = await pool.query(
      "SELECT id FROM workflow_runs WHERE id=$1 AND workspace_id=$2",
      [uuid.parse(req.params.id), req.user.workspace_id],
    );
    if (!run.rowCount) throw notFound();
    res.json({
      items: (
        await pool.query(
          "SELECT agent,tool,duration_ms,status,model_id,created_at FROM agent_traces WHERE run_id=$1 AND workspace_id=$2 ORDER BY id",
          [req.params.id, req.user.workspace_id],
        )
      ).rows,
    });
  });
  router.get("/runs/:id/rankings", async (req, res) => {
    const {
      rows: [run],
    } = await pool.query(
      "SELECT results FROM workflow_runs WHERE id=$1 AND workspace_id=$2",
      [uuid.parse(req.params.id), req.user.workspace_id],
    );
    if (!run) throw notFound();
    const { rows } = await pool.query(
      "SELECT r.id,r.candidate_id,r.original_name,r.format FROM resumes r JOIN candidates c ON c.id=r.candidate_id WHERE r.workspace_id=$1 AND r.id=ANY($2::uuid[]) AND c.deleted_at IS NULL AND r.status='ready'",
      [req.user.workspace_id, (run.results ?? []).map((i) => i.resume_id)],
    );
    const files = new Map(rows.map((r) => [r.id, r]));
    res.json({
      items: (run.results ?? [])
        .filter((i) => files.get(i.resume_id)?.candidate_id === i.id)
        .map((i) => ({ ...i, filename: displayName(files.get(i.resume_id)) })),
    });
  });
  function displayName(r) {
    return r.original_name || "resume-" + r.id.slice(0, 8) + "." + r.format;
  }
  router.get("/runs/:id/rankings/:candidateId/report", async (req, res) => {
    const {
      rows: [row],
    } = await pool.query(
      "SELECT w.job_snapshot,w.created_at,i.item,r.original_name,r.id,r.format FROM workflow_runs w CROSS JOIN LATERAL jsonb_array_elements(w.results) i(item) JOIN resumes r ON r.workspace_id=w.workspace_id AND r.id::text=i.item->>'resume_id' AND r.candidate_id::text=i.item->>'id' JOIN candidates c ON c.id=r.candidate_id AND c.workspace_id=w.workspace_id WHERE w.workspace_id=$1 AND w.id=$2 AND c.id=$3 AND c.deleted_at IS NULL AND r.status='ready' AND w.status IN ('human_review','completed')",
      [
        req.user.workspace_id,
        uuid.parse(req.params.id),
        uuid.parse(req.params.candidateId),
      ],
    );
    if (!row) throw notFound();
    const name = displayName(row);
    const buffer = await report(
      row.job_snapshot,
      row.item,
      name,
      row.created_at,
    );
    res
      .attachment(name.replace(/\.[^.]+$/, "") + " - Match report.docx")
      .send(buffer);
  });
  router.post("/runs/:id/retry", writer, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (db) => {
      const r = await db.query(
        "UPDATE workflow_runs SET status='queued',error_code=NULL,updated_at=now() WHERE id=$1 AND workspace_id=$2 AND status='failed' AND attempts<3 RETURNING id",
        [id, req.user.workspace_id],
      );
      if (!r.rowCount)
        throw new HttpError(
          409,
          "NOT_RETRYABLE",
          "Only failed runs with fewer than three attempts can retry",
        );
      await db.query(
        "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'run',$2)",
        [req.user.workspace_id, id],
      );
      await audit(db, req.user, "run.retry", id);
    });
    res.status(202).json({ id, status: "queued" });
  });
  router.get("/approvals", async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);
    res.json({
      items: (
        await pool.query(
          "SELECT a.*,(SELECT r.original_name FROM resumes r WHERE r.workspace_id=a.workspace_id AND r.candidate_id=a.candidate_id AND r.status!='deleted' ORDER BY r.created_at DESC LIMIT 1) AS original_name FROM approvals a WHERE a.workspace_id=$1 ORDER BY a.created_at DESC LIMIT $2 OFFSET $3",
          [req.user.workspace_id, limit, offset],
        )
      ).rows,
    });
  });
  router.post("/approvals", writer, async (req, res) => {
    const input = z
      .object({
        run_id: uuid,
        candidate_id: uuid,
        action: z.enum(["shortlist", "reject", "offer"]),
        reason: z.string().trim().min(5).max(2000),
      })
      .strict()
      .parse(req.body);
    const approval = await transaction(pool, async (db) => {
      const {
        rows: [run],
      } = await db.query(
        "SELECT * FROM workflow_runs WHERE id=$1 AND workspace_id=$2 AND status IN ('human_review','completed') FOR UPDATE",
        [input.run_id, req.user.workspace_id],
      );
      if (!run)
        throw new HttpError(
          409,
          "RUN_NOT_READY",
          "Ranked run is not ready for review",
        );
      const candidate = await db.query(
        "SELECT id FROM candidates WHERE id=$1 AND workspace_id=$2 AND deleted_at IS NULL FOR SHARE",
        [input.candidate_id, req.user.workspace_id],
      );
      if (
        !candidate.rowCount ||
        !(run.results ?? []).some((c) => c.id === input.candidate_id)
      )
        throw notFound();
      const {
        rows: [row],
      } = await db.query(
        "INSERT INTO approvals(workspace_id,run_id,candidate_id,action,proposed_by,reason,ranking_version) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [
          req.user.workspace_id,
          input.run_id,
          input.candidate_id,
          input.action,
          req.user.id,
          input.reason,
          "ranking-v1",
        ],
      );
      await audit(db, req.user, "approval.proposed", row.id);
      return row;
    });
    res.status(201).json(approval);
  });
  router.post("/approvals/:id/:decision", reviewer, async (req, res) => {
    const decision = z.enum(["approve", "decline"]).parse(req.params.decision);
    const { reason } = z
      .object({ reason: z.string().trim().min(5).max(2000) })
      .strict()
      .parse(req.body);
    const row = await transaction(pool, async (db) => {
      const {
        rows: [current],
      } = await db.query(
        "SELECT a.* FROM approvals a JOIN candidates c ON c.id=a.candidate_id WHERE a.id=$1 AND a.workspace_id=$2 AND c.deleted_at IS NULL FOR UPDATE OF a,c",
        [uuid.parse(req.params.id), req.user.workspace_id],
      );
      if (!current) throw notFound();
      if (current.status !== "pending")
        throw new HttpError(
          409,
          "ALREADY_REVIEWED",
          "Decision already recorded",
        );
      const {
        rows: [updated],
      } = await db.query(
        "UPDATE approvals SET status=$1,reviewed_by=$2,review_reason=$3,reviewed_at=now() WHERE id=$4 RETURNING *",
        [
          decision === "approve" ? "approved" : "declined",
          req.user.id,
          reason,
          current.id,
        ],
      );
      await audit(db, req.user, `approval.${updated.status}`, current.id);
      await db.query(
        "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'run',$2)",
        [req.user.workspace_id, current.run_id],
      );
      return updated;
    });
    res.json(row);
  });
  router.get("/audit-logs", reviewer, async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);
    res.json({
      items: (
        await pool.query(
          "SELECT id,actor_id,action,entity_id,created_at FROM audit_logs WHERE workspace_id=$1 ORDER BY id DESC LIMIT $2 OFFSET $3",
          [req.user.workspace_id, limit, offset],
        )
      ).rows,
    });
  });
  router.get("/candidates", async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);
    res.json({
      items: (
        await pool.query(
          "SELECT id,label,created_at FROM candidates WHERE workspace_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT $2 OFFSET $3",
          [req.user.workspace_id, limit, offset],
        )
      ).rows,
    });
  });
  router.get("/candidates/:id", async (req, res) => {
    const {
      rows: [row],
    } = await pool.query(
      "SELECT id,label FROM candidates WHERE id=$1 AND workspace_id=$2 AND deleted_at IS NULL",
      [uuid.parse(req.params.id), req.user.workspace_id],
    );
    if (!row) throw notFound();
    const resumes = await pool.query(
      "SELECT id,document,status FROM resumes WHERE candidate_id=$1 AND workspace_id=$2 AND status!='deleted'",
      [row.id, req.user.workspace_id],
    );
    res.json({ ...row, resumes: resumes.rows });
  });
  router.delete("/candidates/:id", writer, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        req.user.workspace_id,
      ]);
      const r = await db.query(
        "UPDATE candidates SET deleted_at=now(),label='Erased candidate' WHERE id=$1 AND workspace_id=$2 AND deleted_at IS NULL RETURNING id",
        [id, req.user.workspace_id],
      );
      if (!r.rowCount) throw notFound();
      await db.query(
        "UPDATE resumes SET status='deleted',original_name=NULL,document=NULL WHERE candidate_id=$1",
        [id],
      );
      await db.query(
        "UPDATE tasks SET status='done' WHERE entity_id IN (SELECT id FROM resumes WHERE candidate_id=$1) AND kind IN ('ingest','index') AND status='pending'",
        [id],
      );
      // Invalidate all workspace runs before physical erasure; checkpoints are purged by the worker under the same workspace advisory lock used for workflows.
      await db.query(
        "UPDATE workflow_runs SET results=NULL,status='invalidated',updated_at=now() WHERE workspace_id=$1",
        [req.user.workspace_id],
      );
      await db.query(
        "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'erase',$2)",
        [req.user.workspace_id, id],
      );
      await audit(db, req.user, "candidate.erasure_requested", id);
    });
    res.status(202).json({ id, status: "erasure_pending" });
  });
  router.get("/privacy/tasks", reviewer, async (req, res) => {
    res.json({
      items: (
        await pool.query(
          "SELECT id,entity_id,status,attempts,error_code FROM tasks WHERE workspace_id=$1 AND kind='erase' ORDER BY created_at DESC LIMIT 100",
          [req.user.workspace_id],
        )
      ).rows,
    });
  });
  return router;
}
