import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
let env = await readFile(".env", "utf8");
if (!process.env.SEED_EMAIL) {
  process.env.SEED_EMAIL = "admin@ats.local";
  env = env.replace(/^SEED_EMAIL=.*$/m, `SEED_EMAIL=${process.env.SEED_EMAIL}`);
}
if (!process.env.SEED_PASSWORD) {
  process.env.SEED_PASSWORD = randomBytes(24).toString("base64url");
  env = env.replace(
    /^SEED_PASSWORD=.*$/m,
    `SEED_PASSWORD=${process.env.SEED_PASSWORD}`,
  );
}
await writeFile(".env", env);
await import("./seed.js");
console.log(
  "Local login is configured in ignored .env (SEED_EMAIL and SEED_PASSWORD).",
);
