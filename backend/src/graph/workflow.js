import {
  Annotation,
  StateGraph,
  START,
  END,
  interrupt,
} from "@langchain/langgraph";
import { z } from "zod";
import { ToolRegistry } from "../tools/registry.js";
import { BM25 } from "../retrieval/bm25.js";
import { reciprocalRankFusion } from "../retrieval/rrf.js";
import { requirementsSchema } from "../routes/jobs.js";
import {
  inspectContent,
  redact,
  rankingRequirements,
} from "../security/content.js";
import { validateEvidence } from "../ranking/score.js";
const State = Annotation.Root({
  run_id: Annotation(),
  job: Annotation(),
  candidates: Annotation(),
  retrieval: Annotation(),
  rankings: Annotation(),
  corrections: Annotation({ default: () => 0, reducer: (_, v) => v }),
  feedback: Annotation(),
  approval: Annotation(),
});
const hits = z.array(
  z
    .object({
      id: z.string(),
      score: z.number(),
      rank: z.number().optional(),
      distance: z.number().optional(),
    })
    .passthrough(),
);
export function buildWorkflow({
  checkpointer,
  denseSearch,
  rank,
  trace = async () => {},
  stage = async () => {},
  publish = async () => {},
  validateApproval = async () => false,
}) {
  const registry = new ToolRegistry({
    trace,
    maxCalls: 200,
    deadline: Date.now() + 10 * 60 * 1000,
  });
  registry.register({
    name: "search_bm25",
    description: "Rank authorized candidate documents using BM25",
    permissions: ["retriever"],
    timeout: 10000,
    input: z.object({
      documents: z.array(z.object({ id: z.string(), text: z.string() })),
      query: z.string(),
    }),
    output: hits,
    execute: async (x) => new BM25(x.documents).search(x.query, 50),
  });
  registry.register({
    name: "search_dense",
    description: "Search isolated Chroma collection with local embeddings",
    permissions: ["retriever"],
    timeout: 120000,
    input: z.object({ query: z.string() }),
    output: hits,
    execute: (x) => denseSearch(x.query),
  });
  registry.register({
    name: "fuse_rankings",
    description: "Candidate-level reciprocal rank fusion",
    permissions: ["retriever"],
    timeout: 1000,
    input: z.object({ bm25: hits, dense: hits }),
    output: hits,
    execute: async (x) => reciprocalRankFusion(x),
  });
  const rankedSchema = z
    .object({
      id: z.string(),
      score: z.number().min(0).max(100),
      evidence: z.array(
        z
          .object({
            section_id: z.string(),
            start: z.number().int(),
            end: z.number().int(),
            text: z.string(),
          })
          .passthrough(),
      ),
      missing_must_have: z.array(z.string()),
    })
    .passthrough();
  registry.register({
    name: "rerank_candidates",
    description:
      "Local rubric reranking with evidence validation and decomposed scoring",
    permissions: ["ranker"],
    timeout: 120000,
    input: z.object({ candidate_id: z.string() }),
    output: rankedSchema,
    execute: (x, signal) => rank(x.candidate_id, signal),
  });
  const node = (name, fn) => async (state) => {
    await stage(name);
    const start = performance.now();
    try {
      const result = await fn(state);
      await trace({
        agent: name,
        tool: null,
        status: "ok",
        duration_ms: performance.now() - start,
      });
      return result;
    } catch (error) {
      if (error.name !== "GraphInterrupt")
        await trace({
          agent: name,
          tool: null,
          status: "failed",
          duration_ms: performance.now() - start,
        });
      throw error;
    }
  };
  return new StateGraph(State)
    .addNode(
      "planner",
      node("planner", async (s) => {
        if (!s.job.reviewed) throw new Error("REQUIREMENTS_NOT_REVIEWED");
        if (s.candidates.length > 5000)
          throw new Error("CORPUS_BUDGET_EXCEEDED");
        return {};
      }),
    )
    .addNode(
      "job_extractor",
      node("job_extractor", async (s) => {
        requirementsSchema.parse(s.job.requirements);
        if (inspectContent(JSON.stringify(s.job.requirements)).length)
          throw new Error("UNSAFE_REQUIREMENTS");
        return {};
      }),
    )
    .addNode(
      "retriever",
      node("retriever", async (s) => {
        const query = JSON.stringify(rankingRequirements(s.job.requirements));
        const documents = s.candidates.map((c) => ({
          id: c.candidate_id,
          text: redact(c.document.sections.map((x) => x.text).join("\n")),
        }));
        const bm25 = await registry.invoke(
          "search_bm25",
          { documents, query },
          "retriever",
        );
        const allowed = new Set(documents.map((d) => d.id));
        const dense = (
          await registry.invoke("search_dense", { query }, "retriever")
        ).filter((c) => allowed.has(c.id));
        return {
          retrieval: await registry.invoke(
            "fuse_rankings",
            { bm25, dense },
            "retriever",
          ),
        };
      }),
    )
    .addNode(
      "ranker",
      node("ranker", async (s) => {
        const rankings = [];
        for (const hit of s.retrieval) {
          const candidate = await registry.invoke(
            "rerank_candidates",
            { candidate_id: hit.id },
            "ranker",
          );
          rankings.push({ ...candidate, retrieval: hit });
        }
        rankings.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
        return { rankings: rankings.map((r, i) => ({ ...r, rank: i + 1 })) };
      }),
    )
    .addNode(
      "critic",
      node("critic", async (s) => {
        const invalid = [];
        for (const item of s.rankings) {
          const candidate = s.candidates.find(
            (c) => c.candidate_id === item.id,
          );
          if (
            !candidate ||
            item.evidence.some((e) => !validateEvidence(candidate.document, e))
          )
            invalid.push(item.id);
        }
        return { feedback: invalid };
      }),
    )
    .addNode(
      "correction",
      node("correction", async (s) => {
        if (s.corrections >= 1) throw new Error("EVIDENCE_CORRECTION_LIMIT");
        return {
          rankings: s.rankings.filter((r) => !s.feedback.includes(r.id)),
          corrections: s.corrections + 1,
        };
      }),
    )
    .addNode(
      "compliance",
      node("compliance", async (s) => ({
        rankings: s.rankings.map((r) => ({
          ...r,
          review_required: true,
          flags: [
            ...new Set([
              ...(r.flags ?? []),
              ...(r.missing_must_have.length ? ["missing_must_have"] : []),
            ]),
          ],
        })),
      })),
    )
    .addNode(
      "publish",
      node("publish", async (s) => {
        await publish(s.rankings);
        return {};
      }),
    )
    .addNode("human_review", async (s) => {
      const decision = interrupt({
        run_id: s.run_id,
        action: "authenticated_human_review_required",
      });
      if (!(await validateApproval(decision)))
        throw new Error("INVALID_HUMAN_APPROVAL");
      return { approval: decision };
    })
    .addEdge(START, "planner")
    .addEdge("planner", "job_extractor")
    .addEdge("job_extractor", "retriever")
    .addEdge("retriever", "ranker")
    .addEdge("ranker", "critic")
    .addConditionalEdges(
      "critic",
      (s) => (s.feedback.length ? "correction" : "compliance"),
      ["correction", "compliance"],
    )
    .addEdge("correction", "critic")
    .addEdge("compliance", "publish")
    .addEdge("publish", "human_review")
    .addEdge("human_review", END)
    .compile({ checkpointer });
}
