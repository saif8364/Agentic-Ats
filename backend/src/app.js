import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import path from "node:path";
import pino from "pino";
import { authRoutes } from "./routes/auth.js";
import { jobsRoutes } from "./routes/jobs.js";
import { resumeRoutes } from "./routes/resumes.js";
import { reviewRoutes } from "./routes/review.js";
import { authenticate } from "./middleware/auth.js";
import { errorHandler, HttpError } from "./middleware/errors.js";
import { modelRegistry } from "./models/registry.js";
import { evaluationRoutes } from "./routes/evaluation.js";
import swaggerUi from "swagger-ui-express";
import { openapi } from "./routes/openapi.js";
export function createApp({ pool, config, logger = pino({ level: "info" }) }) {
  const app = express();
  const configured = new URL(config.APP_ORIGIN);
  const origins = new Set([configured.origin]);
  if (
    ["http:", "https:"].includes(configured.protocol) &&
    ["127.0.0.1", "localhost", "[::1]"].includes(configured.hostname)
  ) {
    for (const hostname of ["127.0.0.1", "localhost", "[::1]"]) {
      const alias = new URL(configured);
      alias.hostname = hostname;
      origins.add(alias.origin);
    }
  }
  app.disable("x-powered-by");
  app.use(helmet());
  app.use((req, res, next) => {
    req.id = randomUUID();
    res.set("X-Request-ID", req.id);
    next();
  });
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 180,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );
  app.use(express.json({ limit: "128kb" }));
  app.use(cookieParser());
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      !origins.has(req.get("origin"))
    )
      throw new HttpError(403, "ORIGIN", `Open ${configured.origin} in your browser and try again.`);
    next();
  });
  app.get("/api/health", async (req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "database_unavailable" });
    }
  });
  app.use("/api/v1/auth", authRoutes(pool, config));
  app.use("/api/v1", authenticate(pool, config));
  app.use("/api/v1/jobs", jobsRoutes(pool));
  app.use("/api/v1/resumes", resumeRoutes(pool));
  app.use("/api/v1", reviewRoutes(pool));
  app.use("/api/v1/evaluations", evaluationRoutes());
  app.get("/api/v1/models", (req, res) =>
    res.json({ items: modelRegistry(config) }),
  );
  app.get("/api/v1/openapi.json", (req, res) => res.json(openapi));
  app.use(
    "/docs",
    authenticate(pool, config),
    swaggerUi.serve,
    swaggerUi.setup(openapi),
  );
  app.get("/api/v1/dashboard", async (req, res) => {
    const {
      rows: [stats],
    } = await pool.query(
      `SELECT
   (SELECT count(*)::int FROM jobs WHERE workspace_id=$1 AND NOT archived) AS jobs,
   (SELECT count(*)::int FROM candidates WHERE workspace_id=$1 AND deleted_at IS NULL) AS candidates,
   (SELECT count(*)::int FROM workflow_runs WHERE workspace_id=$1 AND status IN ('human_review','completed')) AS runs,
   (SELECT count(*)::int FROM approvals WHERE workspace_id=$1 AND status='pending') AS approvals`,
      [req.user.workspace_id],
    );
    res.json(stats);
  });
  app.use("/api", (req, res) =>
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Endpoint not found" } }),
  );
  app.use(express.static(path.resolve("frontend")));
  app.use(errorHandler(logger));
  return app;
}
