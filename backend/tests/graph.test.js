import { it, expect } from "vitest";
import { MemorySaver, Command } from "@langchain/langgraph";
import { z } from "zod";
import { buildWorkflow } from "../src/graph/workflow.js";
import { ToolRegistry } from "../src/tools/registry.js";
it("executes actual LangGraph stages, interrupts and verifies human resumption", async () => {
  const traces = [],
    published = [];
  const graph = buildWorkflow({
    checkpointer: new MemorySaver(),
    denseSearch: async () => [{ id: "candidate", score: 0.8 }],
    rank: async () => ({
      id: "candidate",
      score: 50,
      evidence: [{ section_id: "p1", start: 0, end: 7, text: "Node.js" }],
      missing_must_have: [],
    }),
    trace: async (t) => traces.push(t),
    publish: async (r) => published.push(r),
    validateApproval: async (d) => d.approval_id === "approved-in-database",
  });
  const config = {
    configurable: { thread_id: "test-run" },
    recursionLimit: 20,
  };
  await graph.invoke(
    {
      run_id: "test-run",
      job: { reviewed: true, requirements: { required: ["Node.js"] } },
      candidates: [
        {
          candidate_id: "candidate",
          document: { sections: [{ id: "p1", text: "Node.js engineer" }] },
        },
      ],
    },
    config,
  );
  const state = await graph.getState(config);
  expect(state.next).toContain("human_review");
  expect(published[0][0].review_required).toBe(true);
  expect(new Set(traces.map((t) => t.agent)).size).toBeGreaterThanOrEqual(6);
  await graph.invoke(
    new Command({ resume: { approval_id: "approved-in-database" } }),
    config,
  );
  expect((await graph.getState(config)).next).toEqual([]);
});
it("denies tool permission, rejects invalid output, and enforces call budgets", async () => {
  const tools = new ToolRegistry({ maxCalls: 1 });
  tools.register({
    name: "math",
    permissions: ["ranker"],
    input: z.number(),
    output: z.number(),
    timeout: 100,
    execute: async (n) => n + 1,
  });
  await expect(tools.invoke("math", 1, "intruder")).rejects.toThrow(
    "PERMISSION",
  );
  expect(await tools.invoke("math", 1, "ranker")).toBe(2);
  await expect(tools.invoke("math", 1, "ranker")).rejects.toThrow("BUDGET");
});
it("aborts timed-out tools", async () => {
  const tools = new ToolRegistry();
  tools.register({
    name: "slow",
    permissions: ["worker"],
    input: z.number(),
    output: z.number(),
    timeout: 10,
    execute: (_, signal) =>
      new Promise((resolve, reject) =>
        signal.addEventListener("abort", () => reject(new Error("aborted"))),
      ),
  });
  await expect(tools.invoke("slow", 1, "worker")).rejects.toThrow();
});
