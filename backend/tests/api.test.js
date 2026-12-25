import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import { createPool } from "../src/config/db.js";
import { readConfig } from "../src/config/env.js";
import { createApp } from "../src/app.js";
try {
  loadEnvFile(".env");
} catch {}
const enabled = !!process.env.DATABASE_URL;
describe.skipIf(!enabled)("real PostgreSQL API", () => {
  let pool,
    app,
    workspace,
    foreignWorkspace,
    agent,
    csrf,
    jobId,
    reviewAgent,
    reviewCsrf,
    workerLock;
  const suffix = randomUUID();
  const password = "test-password-strong-42";
  beforeAll(async () => {
    const config = readConfig({
      ...process.env,
      NODE_ENV: "test",
      APP_ORIGIN: origin,
    });
    pool = createPool(config.DATABASE_URL);
    app = createApp({ pool, config });
    workspace = (
      await pool.query("INSERT INTO workspaces(name) VALUES($1) RETURNING id", [
        `test-${suffix}`,
      ])
    ).rows[0].id;
    workerLock = await pool.connect();
    await workerLock.query("SELECT pg_advisory_lock(hashtext($1))", [
      workspace,
    ]);
    foreignWorkspace = (
      await pool.query("INSERT INTO workspaces(name) VALUES($1) RETURNING id", [
        `foreign-${suffix}`,
      ])
    ).rows[0].id;
    const hash = await bcrypt.hash(password, 4);
    for (const [email, role] of [
      [`recruiter-${suffix}@example.test`, "recruiter"],
      [`reviewer-${suffix}@example.test`, "reviewer"],
    ])
      await pool.query(
        "INSERT INTO users(workspace_id,email,password_hash,role) VALUES($1,$2,$3,$4)",
        [workspace, email, hash, role],
      );
    agent = request.agent(app);
    const response = await agent
      .post("/api/v1/auth/login")
      .set("Origin", config.APP_ORIGIN)
      .send({ email: `recruiter-${suffix}@example.test`, password });
    expect(response.status).toBe(200);
    csrf = response.body.csrfToken;
    reviewAgent = request.agent(app);
    const r = await reviewAgent
      .post("/api/v1/auth/login")
      .set("Origin", config.APP_ORIGIN)
      .send({ email: `reviewer-${suffix}@example.test`, password });
    reviewCsrf = r.body.csrfToken;
  });
  afterAll(async () => {
    if (!pool) return;
    if (workspace) {
      for (const table of [
        "audit_logs",
        "approvals",
        "agent_traces",
        "tasks",
        "workflow_runs",
        "vector_refs",
        "resumes",
        "candidates",
        "jobs",
      ])
        await pool.query(`DELETE FROM ${table} WHERE workspace_id=$1`, [
          workspace,
        ]);
      await pool.query("DELETE FROM users WHERE workspace_id=$1", [workspace]);
      await pool.query("DELETE FROM workspaces WHERE id=ANY($1::uuid[])", [
        [workspace, foreignWorkspace].filter(Boolean),
      ]);
    }
    if (workerLock) {
      await workerLock.query("SELECT pg_advisory_unlock(hashtext($1))", [
        workspace,
      ]);
      workerLock.release();
    }
    await pool.end();
  });
  const origin = "http://127.0.0.1:3000";
  it("accepts localhost login and keeps the configured scheme and port", async () => {
    const login = (source) =>
      request(app)
        .post("/api/v1/auth/login")
        .set("Origin", source)
        .send({ email: `recruiter-${suffix}@example.test`, password });
    expect((await login("http://localhost:3000")).status).toBe(200);
    for (const source of [
      "http://localhost:3001",
      "https://localhost:3000",
      "http://localhost.example.com:3000",
      "null",
    ]) {
      expect((await login(source)).body.error.code).toBe("ORIGIN");
    }
  });
  it("keeps the same CSRF token on reload without breaking another tab", async () => {
    const result = await agent.get("/api/v1/auth/me");
    expect(result.status).toBe(200);
    expect(result.body.csrfToken).toBe(csrf);
  });
  it("rejects unauthenticated requests", async () => {
    expect((await request(app).get("/api/v1/jobs")).status).toBe(401);
  });
  it("sets HttpOnly and SameSite cookies without password leakage", async () => {
    const r = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email: `reviewer-${suffix}@example.test`, password });
    expect(r.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(r.headers["set-cookie"][0]).toContain("SameSite=Strict");
    expect(JSON.stringify(r.body)).not.toContain("password_hash");
  });
  it("requires origin and CSRF independently", async () => {
    expect((await agent.post("/api/v1/jobs").send({})).status).toBe(403);
    expect(
      (await agent.post("/api/v1/jobs").set("Origin", origin).send({})).status,
    ).toBe(403);
  });
  it("creates a job and enforces workspace isolation", async () => {
    const r = await agent
      .post("/api/v1/jobs")
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf)
      .send({
        title: "Backend developer",
        description: "Build Node.js services using PostgreSQL.",
        requirements: { required: ["Node.js"] },
        reviewed: true,
      });
    expect(r.status).toBe(201);
    jobId = r.body.id;
    const user = (
      await pool.query("SELECT id FROM users WHERE workspace_id=$1 LIMIT 1", [
        workspace,
      ])
    ).rows[0].id;
    const foreign = (
      await pool.query(
        "INSERT INTO jobs(workspace_id,created_by,title,description,weights) VALUES($1,$2,$3,$4,$5) RETURNING id",
        [
          foreignWorkspace,
          user,
          "Private job",
          "Foreign private description",
          { required: 100 },
        ],
      )
    ).rows[0].id;
    expect((await agent.get(`/api/v1/jobs/${foreign}`)).status).toBe(404);

    const post = (path, body, auth = agent, token = csrf) =>
      auth
        .post("/api/v1/cleanup" + path)
        .set("Origin", origin)
        .set("X-CSRF-Token", token)
        .send(body);
    const selection = { jobs: [jobId] };
    await workerLock.query("SELECT pg_advisory_unlock(hashtext($1))", [
      workspace,
    ]);
    try {
      expect(
        (await post("/preview", selection, reviewAgent, reviewCsrf)).status,
      ).toBe(403);
      expect((await post("/preview", { jobs: [jobId, foreign] })).status).toBe(
        404,
      );
      const result = await post("/preview", selection);
      expect(result.status).toBe(200);
      expect(result.body.jobs).toBe(1);
      await pool.query("UPDATE jobs SET version=version+1 WHERE id=$1", [
        jobId,
      ]);
      expect(
        (await post("", { ...selection, token: result.body.token })).status,
      ).toBe(409);
      await pool.query("UPDATE jobs SET version=version-1 WHERE id=$1", [
        jobId,
      ]);
    } finally {
      await workerLock.query("SELECT pg_advisory_lock(hashtext($1))", [
        workspace,
      ]);
      await pool.query("DELETE FROM jobs WHERE id=$1", [foreign]);
    }
  });

  it("deletes only selected rankings and withdraws pending proposals without recording a decision", async () => {
    const actor = (
      await pool.query(
        "SELECT id FROM users WHERE workspace_id=$1 AND role='recruiter'",
        [workspace],
      )
    ).rows[0].id;
    const candidate = (
      await pool.query(
        "INSERT INTO candidates(workspace_id,label) VALUES ($1,'Cleanup fixture') RETURNING id",
        [workspace],
      )
    ).rows[0].id;
    const run = (
      await pool.query(
        "INSERT INTO workflow_runs(workspace_id,job_id,created_by,job_snapshot) VALUES($1,$2,$3,'{}') RETURNING id",
        [workspace, jobId, actor],
      )
    ).rows[0].id;
    const proposal = (
      await pool.query(
        "INSERT INTO approvals(workspace_id,run_id,candidate_id,action,proposed_by,reason,ranking_version) VALUES($1,$2,$3,'shortlist',$4,'Synthetic cleanup test','test') RETURNING id",
        [workspace, run, candidate, actor],
      )
    ).rows[0].id;
    const post = (path, body) =>
      agent
        .post("/api/v1/cleanup" + path)
        .set("Origin", origin)
        .set("X-CSRF-Token", csrf)
        .send(body);
    await workerLock.query("SELECT pg_advisory_unlock(hashtext($1))", [
      workspace,
    ]);
    try {
      const selection = { runs: [run] };
      expect((await post("", selection)).status).toBe(400);
      const preview = await post("/preview", selection);
      expect(preview.body).toMatchObject({
        jobs: 0,
        runs: 1,
        pending: 1,
        resumes: 0,
      });
      expect(
        (await post("", { ...selection, token: preview.body.token })).status,
      ).toBe(200);
      expect((await agent.get("/api/v1/runs/" + run)).status).toBe(404);
      expect((await agent.get("/api/v1/jobs/" + jobId)).status).toBe(200);
      expect(
        (await pool.query("SELECT id FROM approvals WHERE id=$1", [proposal]))
          .rowCount,
      ).toBe(0);
      expect(
        (
          await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1", [
            proposal,
          ])
        ).rows,
      ).toEqual([{ action: "approval.withdrawn" }]);
    } finally {
      await workerLock.query("SELECT pg_advisory_lock(hashtext($1))", [
        workspace,
      ]);
    }
  });
  it("rejects reviewer mutation and invalid weights", async () => {
    expect(
      (
        await reviewAgent
          .post("/api/v1/jobs")
          .set("Origin", origin)
          .set("X-CSRF-Token", reviewCsrf)
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (
        await agent
          .patch(`/api/v1/jobs/${jobId}`)
          .set("Origin", origin)
          .set("X-CSRF-Token", csrf)
          .send({
            version: 1,
            weights: {
              required: 100,
              experience: 100,
              preferred: 0,
              semantic: 0,
              qualifications: 0,
            },
          })
      ).status,
    ).toBe(400);
  });
  it("queues runs with HTTP 202 and rejects fabricated approvals", async () => {
    const r = await agent
      .post(`/api/v1/jobs/${jobId}/runs`)
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf)
      .send({});
    expect(r.status).toBe(202);
    expect(
      (
        await agent
          .post("/api/v1/approvals")
          .set("Origin", origin)
          .set("X-CSRF-Token", csrf)
          .send({
            run_id: r.body.id,
            candidate_id: randomUUID(),
            action: "reject",
            reason: "Must be human reviewed",
          })
      ).status,
    ).toBe(409);
  });
  it("rejects empty or unavailable resume selections without falling back to the workspace", async () => {
    for (const [resume_ids, status] of [
      [[], 400],
      [[randomUUID()], 409],
    ]) {
      const r = await agent
        .post("/api/v1/jobs/" + jobId + "/runs")
        .set("Origin", origin)
        .set("X-CSRF-Token", csrf)
        .send({ resume_ids });
      expect(r.status).toBe(status);
    }
  });
  it("rejects corrupt PDF uploads before durable ingestion", async () => {
    const r = await agent
      .post("/api/v1/resumes/upload")
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf)
      .attach("resumes", Buffer.from("not a PDF"), "fake.pdf");
    expect(r.status).toBe(202);
    expect(r.body.items[0].error).toBe("INVALID_DOCUMENT");
  });
  it("enforces reviewer role, reason, immutable decision and transactional audit", async () => {
    const {
      rows: [candidate],
    } = await pool.query(
      "INSERT INTO candidates(workspace_id,label) VALUES($1,$2) RETURNING id",
      [workspace, "Synthetic approval fixture"],
    );
    const actor = (
      await pool.query(
        "SELECT id FROM users WHERE workspace_id=$1 AND role='recruiter'",
        [workspace],
      )
    ).rows[0].id;
    const {
      rows: [run],
    } = await pool.query(
      "INSERT INTO workflow_runs(workspace_id,job_id,created_by,status,job_snapshot,results) VALUES($1,$2,$3,'human_review','{}',$4) RETURNING id",
      [workspace, jobId, actor, JSON.stringify([{ id: candidate.id }])],
    );
    const proposal = await agent
      .post("/api/v1/approvals")
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf)
      .send({
        run_id: run.id,
        candidate_id: candidate.id,
        action: "reject",
        reason: "Synthetic fixture for approval controls",
      });
    expect(proposal.status).toBe(201);
    const url = `/api/v1/approvals/${proposal.body.id}/approve`;
    expect(
      (
        await agent
          .post(url)
          .set("Origin", origin)
          .set("X-CSRF-Token", csrf)
          .send({ reason: "Unauthorized recruiter" })
      ).status,
    ).toBe(403);
    expect(
      (
        await reviewAgent
          .post(url)
          .set("Origin", origin)
          .set("X-CSRF-Token", reviewCsrf)
          .send({ reason: "" })
      ).status,
    ).toBe(400);
    expect(
      (
        await reviewAgent
          .post(url)
          .set("Origin", origin)
          .set("X-CSRF-Token", reviewCsrf)
          .send({ reason: "Verified synthetic evidence" })
      ).status,
    ).toBe(200);
    expect(
      (
        await reviewAgent
          .post(url)
          .set("Origin", origin)
          .set("X-CSRF-Token", reviewCsrf)
          .send({ reason: "Duplicate review attempt" })
      ).status,
    ).toBe(409);
    expect(
      (
        await pool.query(
          "SELECT id FROM audit_logs WHERE workspace_id=$1 AND entity_id=$2 AND action='approval.approved'",
          [workspace, proposal.body.id],
        )
      ).rowCount,
    ).toBe(1);
  });
  it("revokes logout sessions", async () => {
    const r = await agent
      .post("/api/v1/auth/logout")
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf);
    expect(r.status).toBe(204);
    expect((await agent.get("/api/v1/jobs")).status).toBe(401);
  });
});
