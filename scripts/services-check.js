import { createPool } from "../backend/src/config/db.js";
const results = [];
const pool = createPool(process.env.DATABASE_URL);
try {
  await pool.query("SELECT 1");
  results.push({ service: "PostgreSQL", ok: true });
} catch (e) {
  results.push({
    service: "PostgreSQL",
    ok: false,
    code: e.code ?? "CONNECTION_FAILED",
  });
} finally {
  await pool.end();
}
for (const [service, url] of [
  [
    "Chroma",
    `${process.env.CHROMA_URL ?? "http://127.0.0.1:8000"}/api/v2/heartbeat`,
  ],
  ["Ollama", `${process.env.OLLAMA_URL ?? "http://127.0.0.1:11434"}/api/tags`],
]) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    results.push({ service, ok: r.ok, status: r.status });
  } catch {
    results.push({ service, ok: false, code: "UNAVAILABLE" });
  }
}
console.log(JSON.stringify(results, null, 2));
if (results.some((r) => !r.ok)) process.exitCode = 1;
