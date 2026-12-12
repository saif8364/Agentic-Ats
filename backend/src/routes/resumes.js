import { Router } from "express";
import multer from "multer";
import { randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { validateFile } from "../ingestion/parse.js";
import { transaction } from "../config/db.js";
import { writer } from "../middleware/auth.js";
import { HttpError, notFound } from "../middleware/errors.js";
import { audit } from "../repositories/audit.js";
import { uuid, pagination } from "./jobs.js";
export function resumeRoutes(pool) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 10, fields: 0, parts: 10 },
  });
  router.post(
    "/upload",
    writer,
    upload.array("resumes", 10),
    async (req, res) => {
      if (!req.files?.length)
        throw new HttpError(
          400,
          "FILES_REQUIRED",
          "Select PDF or DOCX resumes",
        );
      const items = [];
      for (const file of req.files) {
        const format = path.extname(file.originalname).slice(1).toLowerCase();
        try {
          await validateFile(file.buffer, format);
        } catch {
          items.push({ status: "failed", error: "INVALID_DOCUMENT" });
          continue;
        }
        const hash = createHash("sha256").update(file.buffer).digest("hex");
        const directory = path.resolve(
          "storage/uploads",
          req.user.workspace_id,
        );
        await mkdir(directory, { recursive: true });
        const id = randomUUID(),
          filePath = path.join(directory, `${id}.${format}`);
        await writeFile(filePath, file.buffer, { flag: "wx" });
        try {
          const result = await transaction(pool, async (db) => {
            await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
              req.user.workspace_id + hash,
            ]);
            const {
              rows: [existing],
            } = await db.query(
              "SELECT id,status FROM resumes WHERE workspace_id=$1 AND content_hash=$2",
              [req.user.workspace_id, hash],
            );
            if (existing) return { id: existing.id, status: "duplicate" };
            const {
              rows: [candidate],
            } = await db.query(
              "INSERT INTO candidates(workspace_id,label) VALUES($1,$2) RETURNING id",
              [req.user.workspace_id, `Candidate ${id.slice(0, 8)}`],
            );
            await db.query(
              "INSERT INTO resumes(id,workspace_id,candidate_id,content_hash,file_path,format) VALUES($1,$2,$3,$4,$5,$6)",
              [id, req.user.workspace_id, candidate.id, hash, filePath, format],
            );
            await db.query(
              "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'ingest',$2)",
              [req.user.workspace_id, id],
            );
            await audit(db, req.user, "resume.uploaded", id);
            return { id, candidate_id: candidate.id, status: "queued" };
          });
          if (result.status === "duplicate") await unlink(filePath);
          items.push(result);
        } catch (error) {
          await unlink(filePath).catch(() => {});
          throw error;
        }
      }
      res.status(202).json({ items });
    },
  );
  router.get("/", async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);
    res.json({
      items: (
        await pool.query(
          "SELECT id,candidate_id,format,status,error_code,created_at FROM resumes WHERE workspace_id=$1 AND status!='deleted' ORDER BY created_at DESC LIMIT $2 OFFSET $3",
          [req.user.workspace_id, limit, offset],
        )
      ).rows,
    });
  });
  router.get("/:id", async (req, res) => {
    const {
      rows: [row],
    } = await pool.query(
      "SELECT id,candidate_id,format,status,document,error_code FROM resumes WHERE id=$1 AND workspace_id=$2 AND status!='deleted'",
      [uuid.parse(req.params.id), req.user.workspace_id],
    );
    if (!row) throw notFound();
    res.json(row);
  });
  router.get("/:id/file", async (req, res) => {
    const {
      rows: [row],
    } = await pool.query(
      "SELECT file_path,format FROM resumes WHERE id=$1 AND workspace_id=$2 AND status!='deleted'",
      [uuid.parse(req.params.id), req.user.workspace_id],
    );
    if (!row?.file_path) throw notFound();
    res.set(
      "Content-Disposition",
      `attachment; filename="resume.${row.format}"`,
    );
    res.sendFile(row.file_path);
  });
  router.post("/:id/retry", writer, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (db) => {
      const r = await db.query(
        "UPDATE resumes SET status='queued',error_code=NULL WHERE id=$1 AND workspace_id=$2 AND status='failed' RETURNING id",
        [id, req.user.workspace_id],
      );
      if (!r.rowCount)
        throw new HttpError(409, "NOT_RETRYABLE", "Resume is not failed");
      await db.query(
        "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'ingest',$2)",
        [req.user.workspace_id, id],
      );
    });
    res.status(202).json({ id, status: "queued" });
  });
  return router;
}
