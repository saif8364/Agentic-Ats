import { readConfig } from "../backend/src/config/env.js";
import { createEmbedder, crossEncode } from "../backend/src/models/local.js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const config = readConfig();
const embed = createEmbedder({ ...config, ALLOW_MODEL_DOWNLOADS: true });
const vectors = await embed(["Model preparation verification"]);
console.log(`Embedding model cached; verified ${vectors[0].length} dimensions`);
const scores = await crossEncode(
  { ...config, ALLOW_MODEL_DOWNLOADS: true },
  "Backend Node.js engineer",
  ["Build Node.js services.", "Prepare restaurant meals."],
);
console.log(
  "Cross encoder cached; live test scores:",
  scores.map((s) => s.raw),
);
await mkdir(config.OCR_LANG_PATH, { recursive: true });
const response = await fetch(
  "https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz",
  { signal: AbortSignal.timeout(120000) },
);
if (!response.ok) throw new Error("OCR language download failed");
await writeFile(
  path.join(config.OCR_LANG_PATH, "eng.traineddata.gz"),
  new Uint8Array(await response.arrayBuffer()),
);
console.log("English OCR language cached");
