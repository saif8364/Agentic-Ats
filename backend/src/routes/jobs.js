import { Router } from "express";
import { z } from "zod";
import { defaultWeights, weightsSchema } from "../ranking/score.js";
import { writer } from "../middleware/auth.js";
import { notFound, HttpError } from "../middleware/errors.js";
import { audit } from "../repositories/audit.js";
import { transaction } from "../config/db.js";
import { inspectContent } from "../security/content.js";
export const uuid = z.string().uuid();
export const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});
export const requirementsSchema = z
  .object({
    required: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
    preferred: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
    experience: z.number().min(0).max(60).default(0),
    qualifications: z
      .array(z.string().trim().min(1).max(200))
      .max(20)
      .default([]),
    responsibilities: z.array(z.string().max(500)).max(30).default([]),
    certifications: z.array(z.string().max(200)).max(20).default([]),
    ambiguous: z.array(z.string().max(500)).max(20).default([]),
  })
  .strict();
const jobSchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().min(20).max(30000),
    requirements: requirementsSchema.prefault({}),
    weights: weightsSchema.default(defaultWeights),
    reviewed: z.boolean().default(false),
  })
  .strict();
export function jobsRoutes(pool) {
  const router = Router();
  router.get("/", async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);
    res.json({
      items: (
        await pool.query(
          "SELECT * FROM jobs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
          [req.user.workspace_id, limit, offset],
        )
      ).rows,
    });
  });
  router.post("/", writer, async (req, res) => {
    const input = jobSchema.parse(req.body);
    const flags = inspectContent(JSON.stringify(input));
    if (flags.length && input.reviewed)
      throw new HttpError(
        422,
        "CRITERIA_REVIEW",
        "Remove flagged criteria before marking requirements reviewed",
      );
    const job = await transaction(pool, async (db) => {
      const {
        rows: [row],
      } = await db.query(
        "INSERT INTO jobs(workspace_id,created_by,title,description,requirements,weights,reviewed) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [
          req.user.workspace_id,
          req.user.id,
          input.title,
          input.description,
          input.requirements,
          input.weights,
          input.reviewed,
        ],
      );
      await audit(db, req.user, "job.created", row.id);
      return row;
    });
    res.status(201).json({ ...job, flags });
  });
  router.get("/:id", async (req, res) => {
    const {
      rows: [row],
    } = await pool.query("SELECT * FROM jobs WHERE id=$1 AND workspace_id=$2", [
      uuid.parse(req.params.id),
      req.user.workspace_id,
    ]);
    if (!row) throw notFound();
    res.json(row);
  });
  router.patch("/:id", writer, async (req, res) => {
    const patch = jobSchema
      .partial()
      .extend({ version: z.number().int().positive() })
      .parse(req.body);
    for (const key of Object.keys(patch))
      if (!Object.hasOwn(req.body, key)) delete patch[key];
    if (!Object.hasOwn(patch, "reviewed")) patch.reviewed = false;
    const row = await transaction(pool, async (db) => {
      const {
        rows: [current],
      } = await db.query(
        "SELECT * FROM jobs WHERE id=$1 AND workspace_id=$2 FOR UPDATE",
        [uuid.parse(req.params.id), req.user.workspace_id],
      );
      if (!current) throw notFound();
      if (current.version !== patch.version)
        throw new HttpError(
          409,
          "STALE_VERSION",
          "Job changed; reload before saving",
        );
      if (current.extraction_status === "queued")
        throw new HttpError(409, "EXTRACTING", "Wait for extraction to finish");
      const input = jobSchema.parse({
        ...Object.fromEntries(
          Object.keys(jobSchema.shape).map((k) => [k, current[k]]),
        ),
        ...Object.fromEntries(
          Object.entries(patch).filter(([k]) => k !== "version"),
        ),
      });
      if (inspectContent(JSON.stringify(input)).length && input.reviewed)
        throw new HttpError(
          422,
          "CRITERIA_REVIEW",
          "Remove flagged criteria before ranking",
        );
      const {
        rows: [updated],
      } = await db.query(
        "UPDATE jobs SET title=$1,description=$2,requirements=$3,weights=$4,reviewed=$5,version=version+1,updated_at=now() WHERE id=$6 RETURNING *",
        [
          input.title,
          input.description,
          input.requirements,
          input.weights,
          input.reviewed,
          current.id,
        ],
      );
      await audit(db, req.user, "job.updated", current.id);
      return updated;
    });
    res.json(row);
  });
  router.delete("/:id", writer, async (req, res) => {
    await transaction(pool, async (db) => {
      const r = await db.query(
        "UPDATE jobs SET archived=true,version=version+1 WHERE id=$1 AND workspace_id=$2 RETURNING id",
        [uuid.parse(req.params.id), req.user.workspace_id],
      );
      if (!r.rowCount) throw notFound();
      await audit(db, req.user, "job.archived", r.rows[0].id);
    });
    res.status(204).end();
  });
  router.post("/:id/runs", writer, async (req, res) => {
    const run = await transaction(pool, async (db) => {
      const {
        rows: [job],
      } = await db.query(
        "SELECT * FROM jobs WHERE id=$1 AND workspace_id=$2 AND NOT archived FOR SHARE",
        [uuid.parse(req.params.id), req.user.workspace_id],
      );
      if (!job) throw notFound();
      if (!job.reviewed)
        throw new HttpError(
          422,
          "REVIEW_REQUIRED",
          "Review job requirements before ranking",
        );
      const { resume_ids: ids, version } = z
        .object({
          resume_ids: z.array(uuid).min(1).max(5000).optional(),
          version: z.number().int().positive().optional(),
        })
        .strict()
        .parse(req.body ?? {});
      if (version && version !== job.version)
        throw new HttpError(
          409,
          "STALE_JOB",
          "The job changed. Refresh and review the updated requirements.",
        );
      if (ids) {
        const selected = await db.query(
          "SELECT r.id FROM resumes r JOIN candidates c ON r.candidate_id=c.id AND c.workspace_id=r.workspace_id WHERE r.workspace_id=$1 AND r.id=ANY($2::uuid[]) AND r.status='ready' AND c.deleted_at IS NULL FOR SHARE",
          [req.user.workspace_id, ids],
        );
        if (selected.rowCount !== ids.length)
          throw new HttpError(
            409,
            "SELECTION_CHANGED",
            "Some resumes are unavailable. Refresh your selection.",
          );
      }
      const {
        rows: [run],
      } = await db.query(
        "INSERT INTO workflow_runs(workspace_id,job_id,created_by,job_snapshot,resume_ids) VALUES($1,$2,$3,$4,$5) RETURNING id,status",
        [req.user.workspace_id, job.id, req.user.id, job, ids ?? null],
      );
      await db.query(
        "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'run',$2)",
        [req.user.workspace_id, run.id],
      );
      await audit(db, req.user, "run.queued", run.id);
      return run;
    });
    res.status(202).json(run);
  });
  router.post("/:id/extract", writer, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (db) => {
      const r = await db.query(
        "UPDATE jobs SET extraction_status='queued',reviewed=false,version=version+1 WHERE id=$1 AND workspace_id=$2 AND NOT archived AND extraction_status!='queued' AND version=$3 RETURNING id",
        [
          id,
          req.user.workspace_id,
          z.number().int().positive().parse(req.body?.version),
        ],
      );
      if (!r.rowCount)
        throw new HttpError(
          409,
          "EXTRACTION_NOT_QUEUED",
          "Job is unavailable or extraction already queued",
        );
      await db.query(
        "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'extract_job',$2)",
        [req.user.workspace_id, id],
      );
      await audit(db, req.user, "job.extraction_queued", id);
    });
    res.status(202).json({ id, status: "queued" });
  });
  return router;
}
