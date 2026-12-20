import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1440, height: 960 });
  let slide = 0;
  async function shot() {
    if (process.env.CAPTURE) {
      await page.waitForTimeout(300);
      await page.screenshot({
        path: "private/demo/" + String(++slide).padStart(2, "0") + ".png",
      });
    }
  }
  const nav = (name) => page.getByRole("link", { name, exact: true }).click();
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.url().endsWith("/auth/me"))
      console.log(r.status(), new URL(r.url()).pathname);
  });
  await page.goto("http://127.0.0.1:8100");
  await page.getByLabel("Email address").waitFor();
  await shot();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByLabel("Email address").fill(process.env.TEST_USER);
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.TEST_SECRET);
  await click("Sign in");
  await page.getByRole("heading", { name: "Rank resumes" }).waitFor();
  await shot();
  await click("+ New job");
  await page.getByLabel("Job title").fill("Backend Engineer");
  await page
    .getByLabel("Job description")
    .fill("Build Node.js and PostgreSQL services for web products.");
  await shot();
  await click("Find skills in description");
  await page.getByText("Check these suggestions before saving.").waitFor();
  await shot();
  await page.getByText("More requirements & scoring weights").click();
  await page.getByLabel("semantic").scrollIntoViewIfNeeded();
  await shot();
  await page
    .getByText("I reviewed these requirements", { exact: false })
    .click();
  await click("Create job");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await shot();
  await page
    .locator("#resume-files")
    .setInputFiles([
      "samples/documents/synthetic-001.pdf",
      "samples/documents/synthetic-002.docx",
    ]);
  await page.locator(".badge.ready").nth(1).waitFor();
  await shot();
  await nav("Resumes");
  await page
    .getByRole("row")
    .filter({ hasText: "synthetic-001.pdf" })
    .getByRole("button", { name: "Inspect" })
    .click();
  await page.locator("dialog .evidence").first().waitFor();
  await shot();
  await page.keyboard.press("Escape");
  await nav("Overview");
  await page.getByLabel("Job post").selectOption({ label: "Backend Engineer" });
  await click("Select all");
  await click("Rank resumes");
  await page.locator(".candidate-file").first().waitFor();
  assert.equal(await page.locator(".candidate-file").count(), 2);
  await shot();
  await page.getByRole("button", { name: "Why this score?" }).first().click();
  await page.locator("dialog .evidence").first().waitFor();
  await shot();
  await page.locator("dialog .evidence").last().scrollIntoViewIfNeeded();
  await shot();
  await page.keyboard.press("Escape");
  for (const box of await page.locator(".rankings input").all())
    await box.check();
  await click("Compare 2 candidates");
  await shot();
  await page.keyboard.press("Escape");
  await page.getByText("Processing details").click();
  await page.getByText("span-verifier").scrollIntoViewIfNeeded();
  await shot();
  await page.getByRole("button", { name: "Propose decision" }).first().click();
  await page
    .getByLabel("Reason for the decision")
    .fill(
      "Synthetic demonstration only. Verify evidence against the original file before any decision.",
    );
  await shot();
  await click("Send for human review");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await nav("Human approvals");
  await page.locator(".badge.pending").first().waitFor();
  await shot();
  await nav("Rankings");
  await page.getByRole("link", { name: "Backend Engineer" }).click();
  await page.locator(".candidate-file").first().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  for (const [name, heading] of [
    ["Model registry", "Model registry"],
    ["Evaluation", "Evaluation evidence"],
    ["Audit & privacy", "Resume retention"],
    ["Overview", "Rank resumes"],
  ]) {
    await page.getByRole("link", { name, exact: true }).click();
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    if (name !== "Overview") await shot();
  }
  await click("Clean up");
  await page
    .locator("dialog")
    .getByLabel("What to delete")
    .selectOption("candidates");
  await click("Select all shown");
  await shot();
  await click("Review deletion");
  await page.getByRole("button", { name: "Delete permanently" }).waitFor();
  await shot();
  await click("Delete permanently");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await click("Sign out");
  await page.getByLabel("Email address").waitFor();
  assert.deepEqual(errors, []);
  console.log("Browser journey passed");
} finally {
  await browser.close();
}
