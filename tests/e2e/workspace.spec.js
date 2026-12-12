import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import { test, expect } from "@playwright/test";
import path from "node:path";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { createPool } from "../../backend/src/config/db.js";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { ChromaStore } from "../../backend/src/retrieval/vector-store/chroma.js";
import { readConfig } from "../../backend/src/config/env.js";
import { unlink } from "node:fs/promises";
const workspace = randomUUID();
const email = workspace + "@example.test",
  password = randomUUID();
let pool;
test.beforeAll(async () => {
  pool = createPool(process.env.DATABASE_URL);
  await pool.query(
    "INSERT INTO workspaces(id,name) VALUES($1,'Browser test')",
    [workspace],
  );
  await pool.query(
    "INSERT INTO users(workspace_id,email,password_hash,role) VALUES($1,$2,$3,'administrator')",
    [workspace, email, await bcrypt.hash(password, 5)],
  );
});
test.afterAll(async () => {
  const lock = await pool.connect();
  try {
    await lock.query("BEGIN");
    await lock.query("SELECT pg_advisory_xact_lock(hashtext($1))", [workspace]);
    const rows = async (table) =>
      (
        await lock.query("SELECT * FROM " + table + " WHERE workspace_id=$1", [
          workspace,
        ])
      ).rows;
    const saver = new PostgresSaver(pool);
    for (const run of await rows("workflow_runs"))
      await saver.deleteThread(run.id);
    const store = new ChromaStore(readConfig());
    for (const index of await rows("index_versions"))
      await store.client.deleteCollection({ name: index.collection_name });
    for (const resume of await rows("resumes")) {
      if (
        resume.file_path &&
        path.dirname(resume.file_path) ===
          path.resolve("storage/uploads", workspace)
      )
        await unlink(resume.file_path);
    }
    for (const table of [
      "audit_logs",
      "approvals",
      "agent_traces",
      "tasks",
      "workflow_runs",
      "vector_refs",
      "index_versions",
      "resumes",
      "candidates",
      "jobs",
      "users",
    ])
      await lock.query("DELETE FROM " + table + " WHERE workspace_id=$1", [
        workspace,
      ]);
    await lock.query("DELETE FROM workspaces WHERE id=$1", [workspace]);
    await lock.query("COMMIT");
  } catch (error) {
    await lock.query("ROLLBACK");
    throw error;
  } finally {
    lock.release();
    await pool.end();
  }
});
test("login, empty/real dashboard, job creation and model registry are accessible", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Rank resumes" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Jobs", exact: true }).click();
  await page.getByRole("button", { name: "+ Create a job" }).click();
  const title = `Browser test ${Date.now()}`;
  await page.getByLabel("Job title").fill(title);
  await page
    .getByLabel("Job description")
    .fill(
      "Build Node.js backend services with PostgreSQL and automated tests.",
    );
  await page.getByLabel("Required skills").fill("Node.js, PostgreSQL");
  await page
    .getByText("I reviewed these requirements", { exact: false })
    .click();
  await page.getByRole("button", { name: "Create job", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: title, exact: true }) })
    .getByRole("button", { name: "Archive" })
    .click();
  await expect(
    page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: title, exact: true }) }),
  ).toContainText("archived");
  await page.getByRole("link", { name: "Model registry" }).click();
  await expect(
    page.getByRole("heading", { name: "Model registry", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/workspace-desktop.png",
    fullPage: true,
  });
  const nav = page.getByRole("navigation");
  await expect(nav.locator('a[aria-current="page"]')).toHaveText(
    "Model registry",
  );
  await expect(nav.locator("a svg")).toHaveCount(8);
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.locator("#menu-toggle");
  await menu.click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await nav.getByRole("link", { name: "Rankings" }).click();
  await expect(nav).toBeHidden();
  await expect(page.getByRole("heading", { name: "Rankings" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("mobile login fits without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByLabel("Email address")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("real recruiter journey: upload, hybrid ranking, evidence, comparison, human approval, audit", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.route("**/*", (route) => {
    const host = new URL(route.request().url()).hostname;
    return ["127.0.0.1", "localhost"].includes(host)
      ? route.continue()
      : route.abort();
  });
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Resumes", exact: true }).click();
  await page
    .locator("#resume-files")
    .setInputFiles([
      path.resolve("evaluation/golden-set/documents/synthetic-001.pdf"),
      path.resolve("evaluation/golden-set/documents/synthetic-003.pdf"),
      path.resolve("evaluation/golden-set/documents/synthetic-005.pdf"),
    ]);
  await expect
    .poll(
      async () => {
        await page
          .getByRole("button", { name: "Refresh", exact: true })
          .click();
        return page.locator(".badge.ready").count();
      },
      { timeout: 90000, intervals: [2000] },
    )
    .toBeGreaterThanOrEqual(3);
  await page.getByRole("link", { name: "Jobs", exact: true }).click();
  await page.getByRole("button", { name: "+ Create a job" }).click();
  const job = `Synthetic journey ${Date.now()}`;
  await page.getByLabel("Job title").fill(job);
  await page
    .getByLabel("Job description")
    .fill(
      "Build Node.js backend services using PostgreSQL, JavaScript, and Express.",
    );
  await page.getByLabel("Required skills").fill("Node.js, PostgreSQL");
  await page
    .getByText("I reviewed these requirements", { exact: false })
    .click();
  await page.getByRole("button", { name: "Create job", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("row")
    .filter({ hasText: job })
    .getByRole("button", { name: "Extract requirements" })
    .click();
  await expect(
    page.getByText("Draft from job-rule-extractor-v1", { exact: false }),
  ).toBeVisible({ timeout: 45000 });
  await expect(page.getByLabel("Required skills")).toHaveValue(/PostgreSQL/);
  const reviewed = page.getByRole("checkbox", { name: /I reviewed/ });
  await expect(reviewed).not.toBeChecked();
  await reviewed.check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("dialog")).not.toBeVisible();
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: job, exact: true }) })
    .getByRole("button", { name: "Run ranking" })
    .click();
  await expect(page.getByLabel("Job post")).toHaveValue(/.+/);
  await expect(
    page.getByRole("button", { name: "Rank resumes" }),
  ).toBeDisabled();
  await page.getByLabel(/synthetic-001.pdf/).check();
  await page.getByLabel(/synthetic-003.pdf/).check();
  await page.screenshot({ path: "test-results/choose.png", fullPage: true });
  await page.getByRole("button", { name: "Rank resumes" }).click();
  await expect(
    page.getByRole("button", { name: "Why this score?", exact: true }).first(),
  ).toBeVisible({ timeout: 120000 });
  await expect(page.locator(".candidate-file")).toHaveCount(2);
  await expect(page.getByText("synthetic-005.pdf")).toHaveCount(0);
  const row = page
    .locator(".candidate-file")
    .filter({ hasText: "synthetic-001.pdf" });
  async function download(label) {
    const received = page.waitForEvent("download");
    await row.getByRole("link", { name: label }).click();
    const file = await received;
    return {
      name: file.suggestedFilename(),
      buffer: await readFile(await file.path()),
    };
  }
  const original = await download("Download resume");
  expect(original.name).toBe("synthetic-001.pdf");
  expect(
    original.buffer.equals(
      await readFile("evaluation/golden-set/documents/synthetic-001.pdf"),
    ),
  ).toBe(true);
  const report = await download("Match report");
  expect(report.name).toBe("synthetic-001 - Match report.docx");
  const { value } = await mammoth.extractRawText({ buffer: report.buffer });
  expect(value).toContain(job);
  expect(value).toContain("Page 1");
  expect(value).toContain("Required skills");
  await page.screenshot({ path: "test-results/results.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("link", { name: "Match report (.docx)" }).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/mobile-results.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page
    .getByRole("button", { name: "Why this score?", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Candidate explanation" }),
  ).toBeVisible();
  await expect(page.locator("dialog .evidence").first()).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const checks = page.getByRole("checkbox");
  await checks.nth(0).check();
  await checks.nth(1).check();
  await page.getByRole("button", { name: "Compare 2 candidates" }).click();
  await expect(
    page.getByRole("heading", { name: "Candidate comparison" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Propose decision" }).first().click();
  await page
    .getByLabel("Reason for the decision")
    .fill("Synthetic integration test only; not a real hiring decision.");
  await page.getByRole("button", { name: "Send for human review" }).click();
  await expect(page.locator("dialog")).not.toBeVisible();
  await page
    .getByRole("link", { name: "Human approvals", exact: true })
    .click();
  await page
    .getByRole("button", { name: "approve", exact: true })
    .first()
    .click();
  await page
    .getByLabel("Record your review reason")
    .fill("Verified synthetic resume evidence for integration test.");
  await page.getByRole("button", { name: "Confirm approve" }).click();
  await expect(page.locator(".badge.approved").first()).toBeVisible();
  await page
    .getByRole("link", { name: "Audit & privacy", exact: true })
    .click();
  await expect(
    page.getByRole("cell", { name: "approval.approved", exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });
  const click = async (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const modal = page.locator("dialog");
  await click("Clean up");
  await modal.getByLabel("What to delete").selectOption("candidates");
  await modal.getByLabel("synthetic-005.pdf").check();
  await click("Review deletion");
  await expect(modal).toContainText("Delete 1 resume?");
  await click("Delete permanently");
  await expect(page.getByLabel(/synthetic-005.pdf/)).toHaveCount(0);
  await expect(page.locator(".history-item")).toContainText(job);
  const linked = await pool.query(
    "SELECT id FROM workflow_runs WHERE workspace_id=$1",
    [workspace],
  );
  const runId = linked.rows[0].id;
  await expect
    .poll(
      async () =>
        (
          await pool.query(
            "SELECT status FROM tasks WHERE workspace_id=$1 AND kind='erase'",
            [workspace],
          )
        ).rows[0]?.status,
      { timeout: 30000 },
    )
    .toBe("done");
  expect(
    (
      await pool.query("SELECT thread_id FROM checkpoints WHERE thread_id=$1", [
        runId,
      ])
    ).rowCount,
  ).toBeGreaterThan(0);
  await page.getByRole("link", { name: "Jobs", exact: true }).click();
  const remove = page
    .getByRole("row")
    .filter({ hasText: job })
    .getByRole("button", { name: "Delete", exact: true });
  await remove.click();
  await expect(modal).toContainText("Delete 1 job, 1 ranking?");
  await click("Cancel");
  await remove.click();
  await click("Delete permanently");
  await expect(page.getByText(job)).toHaveCount(0);
  await expect(modal).not.toBeVisible();
  expect(
    (
      await pool.query("SELECT thread_id FROM checkpoints WHERE thread_id=$1", [
        runId,
      ])
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await pool.query(
        "SELECT status FROM approvals WHERE workspace_id=$1 AND deleted_run_id=$2",
        [workspace, runId],
      )
    ).rows,
  ).toEqual([{ status: "approved" }]);
  expect(
    (
      await pool.query(
        "SELECT id FROM resumes WHERE workspace_id=$1 AND status='ready'",
        [workspace],
      )
    ).rowCount,
  ).toBe(2);
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await click("Clean up");
  await modal.getByLabel("What to delete").selectOption("candidates");
  await click("Select all shown");
  await expect(modal).toContainText("2 selected");
  await click("Review deletion");
  await expect(modal).toContainText("Delete 2 resumes?");
  await click("Delete permanently");
  await expect(modal).not.toBeVisible();
  await expect(page.getByLabel(/synthetic-00/)).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (
          await pool.query(
            "SELECT id FROM tasks WHERE workspace_id=$1 AND kind='erase' AND status='done'",
            [workspace],
          )
        ).rowCount,
      { timeout: 30000 },
    )
    .toBe(3);
});

test("dashboard adds a new job and automatically selects an uploaded Word resume by its original name", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "+ New job" }).click();
  await page.getByLabel("Job title").fill("Data analyst");
  await page
    .getByLabel("Job description")
    .fill("Analyze financial records using SQL.");
  await page.getByLabel("Required skills").fill("SQL");
  await page.getByRole("checkbox", { name: /I reviewed/ }).check();
  await page.getByRole("button", { name: "Create job", exact: true }).click();
  await expect(page.locator("select option:checked")).toHaveText(
    "Data analyst",
  );
  const name = "Zo\u00eb Khan - CV.docx";
  const buffer = await readFile(
    "evaluation/golden-set/documents/synthetic-002.docx",
  );
  await page.locator("#resume-files").setInputFiles({
    name,
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer,
  });
  await expect(page.getByLabel(name)).toBeChecked();
  await expect(page.getByRole("button", { name: "Rank resumes" })).toBeEnabled({
    timeout: 45000,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/mobile-dashboard.png",
    fullPage: true,
  });
});
