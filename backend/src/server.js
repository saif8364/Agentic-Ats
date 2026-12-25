import { readConfig } from "./config/env.js";
import { createPool } from "./config/db.js";
import { createApp } from "./app.js";
const config = readConfig(),
  pool = createPool(config.DATABASE_URL);
await pool.query("SELECT 1");
const server = createApp({ pool, config }).listen(
  config.PORT,
  config.HOST,
  async (error) => {
    if (!error) {
      console.log(`ATS listening at ${config.APP_ORIGIN}`);
      return;
    }
    console.error(
      error.code === "EADDRINUSE"
        ? `ATS could not start. Port ${config.PORT} is busy. Set PORT and APP_ORIGIN to the same free port in .env and restart.`
        : `ATS could not listen on ${config.HOST}:${config.PORT} (${error.code}).`,
    );
    process.exitCode = 1;
    await pool.end();
  },
);
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGINT", close);
process.on("SIGTERM", close);
