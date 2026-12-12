import { writeFile, mkdir } from "node:fs/promises";
import { openapi } from "../backend/src/routes/openapi.js";
await mkdir("docs/api", { recursive: true });
await writeFile("docs/api/openapi.json", JSON.stringify(openapi, null, 2));
console.log("OpenAPI 3.1 exported");
