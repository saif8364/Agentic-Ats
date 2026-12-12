import { z } from "zod";

const loopbackUrl = z
  .string()
  .url()
  .refine(
    (value) =>
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname),
    "Local services must use loopback",
  );
export function readConfig(env = process.env) {
  return z
    .object({
      HOST: z.enum(["127.0.0.1", "localhost", "::1"]).default("127.0.0.1"),
      PORT: z.coerce.number().int().min(1).max(65535).default(3000),
      APP_ORIGIN: z.string().url().default("http://127.0.0.1:3000"),
      DATABASE_URL: z.string().min(1),
      JWT_SECRET: z.string().min(32),
      NODE_ENV: z
        .enum(["development", "test", "production"])
        .default("development"),
      CHROMA_URL: loopbackUrl.default("http://127.0.0.1:8000"),
      CHROMA_COLLECTION_PREFIX: z
        .string()
        .regex(/^[a-z][a-z0-9_-]*$/)
        .default("ats"),
      EMBEDDING_MODEL: z.string().default("Xenova/all-MiniLM-L6-v2"),
      EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(384),
      RERANKER_MODEL: z.string().default("Xenova/ms-marco-MiniLM-L-6-v2"),
      RERANKER_PROVIDER: z
        .enum(["cross_encoder", "ollama"])
        .default("cross_encoder"),
      JOB_EXTRACTOR_PROVIDER: z.enum(["rules", "ollama"]).default("rules"),
      MODEL_CACHE: z.string().default("./storage/models"),
      ALLOW_MODEL_DOWNLOADS: z
        .enum(["true", "false"])
        .default("false")
        .transform((v) => v === "true"),
      OLLAMA_URL: loopbackUrl.default("http://127.0.0.1:11434"),
      OLLAMA_MODEL: z.string().default("qwen2.5:1.5b"),
      OCR_LANG_PATH: z.string().default("./storage/ocr"),
    })
    .parse(env);
}
