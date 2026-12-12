import { it, expect } from "vitest";
import { loadEnvFile } from "node:process";
import { randomUUID } from "node:crypto";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import {
  Annotation,
  StateGraph,
  START,
  END,
  interrupt,
  Command,
} from "@langchain/langgraph";
import { createPool } from "../src/config/db.js";
try {
  loadEnvFile(".env");
} catch {}
it.skipIf(!process.env.DATABASE_URL)(
  "recovers a real PostgreSQL checkpoint in a new graph instance and erases its thread",
  async () => {
    const pool = createPool(process.env.DATABASE_URL),
      saver = new PostgresSaver(pool),
      id = `test-${randomUUID()}`;
    try {
      await saver.setup();
      const State = Annotation.Root({ value: Annotation() });
      const build = () =>
        new StateGraph(State)
          .addNode("review", (s) => ({ value: interrupt({ value: s.value }) }))
          .addEdge(START, "review")
          .addEdge("review", END)
          .compile({ checkpointer: saver });
      const cfg = { configurable: { thread_id: id } };
      await build().invoke({ value: "synthetic evidence" }, cfg);
      const recovered = build();
      expect((await recovered.getState(cfg)).next).toEqual(["review"]);
      await recovered.invoke(new Command({ resume: "human-reviewed" }), cfg);
      expect((await recovered.getState(cfg)).values.value).toBe(
        "human-reviewed",
      );
      await saver.deleteThread(id);
      expect(await saver.getTuple(cfg)).toBeUndefined();
    } finally {
      await saver.deleteThread(id);
      await pool.end();
    }
  },
);
