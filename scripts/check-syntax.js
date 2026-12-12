import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
async function scan(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await scan(path);
    else if (path.endsWith(".js")) {
      const result = spawnSync(process.execPath, ["--check", path], {
        encoding: "utf8",
      });
      if (result.status !== 0) {
        process.stderr.write(result.stderr);
        process.exitCode = 1;
      }
    }
  }
}
for (const directory of [
  "backend",
  "frontend/js",
  "scripts",
  "evaluation/metrics",
])
  await scan(directory);
if (!process.exitCode) console.log("JavaScript syntax checks passed");
