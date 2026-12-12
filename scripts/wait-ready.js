import { setTimeout as pause } from "node:timers/promises";
const urls = process.argv.slice(2);
if (!urls.length) urls.push("http://127.0.0.1:3000/api/health");
for (const url of urls) {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      ready = (await fetch(url, { signal: AbortSignal.timeout(1000) })).ok;
    } catch {}
    if (ready) break;
    await pause(1000);
  }
  if (!ready) throw new Error(`Service not ready: ${new URL(url).host}`);
  console.log(`Ready: ${new URL(url).host}`);
}
