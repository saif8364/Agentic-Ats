import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
const data = resolve("storage/chroma");
mkdirSync(data, { recursive: true });
const cli = resolve(
  process.platform === "win32"
    ? ".venv/Scripts/chroma.exe"
    : ".venv/bin/chroma",
);
const server = spawn(
  cli,
  ["run", "--path", data, "--host", "127.0.0.1", "--port", "8000"],
  {
    stdio: "inherit",
    env: { ...process.env, ANONYMIZED_TELEMETRY: "False" },
  },
);
server.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
