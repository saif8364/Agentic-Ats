import { readFile, access } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
import { createPool } from "../backend/src/config/db.js";
import { ChromaStore } from "../backend/src/retrieval/vector-store/chroma.js";
import { readConfig } from "../backend/src/config/env.js";
const config = readConfig(),
  pool = createPool(config.DATABASE_URL),
  store = new ChromaStore(config);
let cookie, csrf;
async function request(route, method = "GET", body) {
  const response = await fetch(`${config.APP_ORIGIN}/api/v1${route}`, {
    method,
    headers: {
      Origin: config.APP_ORIGIN,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      ...(body && !(body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
    },
    body:
      body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok)
    throw new Error(`${response.status}: ${JSON.stringify(data)}`);
  if (response.headers.get("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  return data;
}
try {
  const login = await request("/auth/login", "POST", {
    email: process.env.SEED_EMAIL,
    password: process.env.SEED_PASSWORD,
  });
  csrf = login.csrfToken;
  const form = new FormData();
  form.append(
    "resumes",
    new Blob([
      await readFile("evaluation/golden-set/documents/synthetic-004.docx"),
    ]),
    "synthetic-erasure.docx",
  );
  const upload = await request("/resumes/upload", "POST", form),
    id = upload.items[0].id;
  let resume;
  for (let i = 0; i < 90; i++) {
    resume = await request(`/resumes/${id}`);
    if (resume.status === "ready") break;
    if (resume.status === "failed") throw new Error("Ingestion failed");
    await pause(1000);
  }
  assert.equal(resume.status, "ready");
  const original = (
    await pool.query("SELECT file_path,workspace_id FROM resumes WHERE id=$1", [
      id,
    ])
  ).rows[0];
  const threads = await pool.query(
    "SELECT id FROM workflow_runs WHERE workspace_id=$1 AND (resume_ids IS NULL OR $2=ANY(resume_ids))",
    [original.workspace_id, id],
  );
  await request(`/candidates/${resume.candidate_id}`, "DELETE");
  const remaining = await request("/candidates?limit=100");
  assert.ok(!remaining.items.some((c) => c.id === resume.candidate_id));
  let task;
  for (let i = 0; i < 90; i++) {
    task = (
      await pool.query(
        "SELECT status FROM tasks WHERE entity_id=$1 AND kind='erase' ORDER BY created_at DESC LIMIT 1",
        [resume.candidate_id],
      )
    ).rows[0];
    if (task.status === "done") break;
    await pause(1000);
  }
  assert.equal(task.status, "done");
  const erased = (
    await pool.query("SELECT file_path,document FROM resumes WHERE id=$1", [id])
  ).rows[0];
  assert.equal(erased.file_path, null);
  assert.equal(erased.document, null);
  await assert.rejects(access(original.file_path));
  assert.equal(
    (await pool.query("SELECT id FROM vector_refs WHERE resume_id=$1", [id]))
      .rowCount,
    0,
  );
  for (const index of (
    await pool.query(
      "SELECT collection_name FROM index_versions WHERE workspace_id=$1",
      [original.workspace_id],
    )
  ).rows) {
    const c = await store.collection(index.collection_name);
    assert.equal((await c.get({ where: { resume_id: id } })).ids.length, 0);
  }
  for (const run of threads.rows)
    assert.equal(
      (
        await pool.query(
          "SELECT thread_id FROM checkpoints WHERE thread_id=$1",
          [run.id],
        )
      ).rowCount,
      0,
    );
  console.log(
    "Verified candidate exclusion, file/text/vector/reference erasure, all recorded index versions, and affected checkpoint removal.",
  );
} finally {
  await pool.end();
}
