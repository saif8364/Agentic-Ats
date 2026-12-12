import { readConfig } from "./config/env.js";
import { createPool } from "./config/db.js";
import { createApp } from "./app.js";
const config = readConfig(),
  pool = createPool(config.DATABASE_URL);
await pool.query("SELECT 1");
const server = createApp({ pool, config }).listen(
  config.PORT,
  config.HOST,
  () => console.log(`ATS listening at ${config.APP_ORIGIN}`),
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
