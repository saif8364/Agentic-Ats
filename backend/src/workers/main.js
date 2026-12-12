import { readConfig } from "../config/env.js";
import { createPool, transaction } from "../config/db.js";
import { parseResume } from "../ingestion/parse.js";
import { ChromaStore } from "../retrieval/vector-store/chroma.js";
import { createEmbedder } from "../models/local.js";
import { indexResume, activeIndex } from "../services/indexing.js";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { Command } from "@langchain/langgraph";
import { buildWorkflow } from "../graph/workflow.js";
import { rankCandidate } from "../ranking/rank.js";
import { extractJob } from "../agents/job-extractor.js";
import { unlink } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
const config = readConfig(),
  pool = createPool(config.DATABASE_URL),
  store = new ChromaStore(config),
  embed = createEmbedder(config),
  saver = new PostgresSaver(pool);
await saver.setup();
let stopped = false;
process.on("SIGINT", () => {
  stopped = true;
});
process.on("SIGTERM", () => {
  stopped = true;
});
async function perform(task) {
  if (task.kind === "extract_job") {
    const {
      rows: [job],
    } = await pool.query(
      "SELECT * FROM jobs WHERE id=$1 AND workspace_id=$2 AND NOT archived",
      [task.entity_id, task.workspace_id],
    );
    if (!job) return;
    const result = await extractJob(job.description, config);
    const updated = await pool.query(
      "UPDATE jobs SET requirements=$1,extraction_status='completed',extraction_model=$2,reviewed=false,version=version+1 WHERE id=$3 AND version=$4",
      [result.output, result.model_id, job.id, job.version],
    );
    if (!updated.rowCount)
      await pool.query(
        "UPDATE jobs SET extraction_status='stale' WHERE id=$1",
        [job.id],
      );
    return;
  }
  if (task.kind === "ingest" || task.kind === "index") {
    const {
      rows: [resume],
    } = await pool.query(
      "SELECT r.* FROM resumes r JOIN candidates c ON c.id=r.candidate_id WHERE r.id=$1 AND r.workspace_id=$2 AND c.deleted_at IS NULL AND r.status!='deleted'",
      [task.entity_id, task.workspace_id],
    );
    if (!resume) return;
    if (task.kind === "ingest") {
      await pool.query("UPDATE resumes SET status='processing' WHERE id=$1", [
        resume.id,
      ]);
      const document = await parseResume(
        resume.file_path,
        resume.format,
        config,
      );
      await transaction(pool, async (db) => {
        await db.query(
          "UPDATE resumes SET document=$1 WHERE id=$2 AND status!='deleted'",
          [document, resume.id],
        );
        await db.query(
          "INSERT INTO tasks(workspace_id,kind,entity_id) VALUES($1,'index',$2)",
          [resume.workspace_id, resume.id],
        );
      });
    } else await indexResume(pool, store, embed, config, resume);
  } else if (task.kind === "run") {
    const {
      rows: [run],
    } = await pool.query(
      "SELECT * FROM workflow_runs WHERE id=$1 AND workspace_id=$2",
      [task.entity_id, task.workspace_id],
    );
    if (!run || ["invalidated", "completed"].includes(run.status)) return;
    const { rows: candidates } = await pool.query(
      "SELECT DISTINCT ON(r.candidate_id) r.id,r.candidate_id,r.document FROM resumes r JOIN candidates c ON c.id=r.candidate_id WHERE r.workspace_id=$1 AND ($2::uuid[] IS NULL OR r.id=ANY($2)) AND r.status='ready' AND c.deleted_at IS NULL ORDER BY r.candidate_id,r.created_at DESC",
      [task.workspace_id, run.resume_ids],
    );
    const index = await activeIndex(pool, store, config, task.workspace_id);
    const graph = buildWorkflow({
      checkpointer: saver,
      denseSearch: async (query) =>
        store.search(
          index.collection_name,
          (await embed([query]))[0],
          task.workspace_id,
          50,
          run.resume_ids,
        ),
      rank: async (id, signal) =>
        rankCandidate(
          run.job_snapshot,
          candidates.find((c) => c.candidate_id === id),
          config,
          signal,
        ),
      trace: async (t) => {
        await pool.query(
          "INSERT INTO agent_traces(workspace_id,run_id,agent,tool,duration_ms,status) VALUES($1,$2,$3,$4,$5,$6)",
          [task.workspace_id, run.id, t.agent, t.tool, t.duration_ms, t.status],
        );
      },
      stage: async (stage) => {
        await pool.query(
          "UPDATE workflow_runs SET stage=$1,updated_at=now() WHERE id=$2",
          [stage, run.id],
        );
      },
      publish: async (results) => {
        await pool.query(
          "UPDATE workflow_runs SET results=$1,status='human_review',stage='human_review',updated_at=now() WHERE id=$2 AND status!='invalidated'",
          [JSON.stringify(results), run.id],
        );
      },
      validateApproval: async (decision) =>
        (
          await pool.query(
            "SELECT id FROM approvals WHERE id=$1 AND run_id=$2 AND workspace_id=$3 AND status IN ('approved','declined') AND reviewed_by IS NOT NULL",
            [decision.approval_id, run.id, task.workspace_id],
          )
        ).rowCount > 0,
    });
    const graphConfig = {
      configurable: { thread_id: run.id },
      recursionLimit: 20,
    };
    if (run.status === "human_review") {
      const {
        rows: [approval],
      } = await pool.query(
        "SELECT id FROM approvals WHERE run_id=$1 AND workspace_id=$2 AND status IN ('approved','declined') ORDER BY reviewed_at DESC LIMIT 1",
        [run.id, task.workspace_id],
      );
      if (!approval) return;
      await graph.invoke(
        new Command({ resume: { approval_id: approval.id } }),
        graphConfig,
      );
      await pool.query(
        "UPDATE workflow_runs SET status='completed',stage='completed',updated_at=now() WHERE id=$1",
        [run.id],
      );
    } else {
      await pool.query(
        "UPDATE workflow_runs SET status='running',attempts=attempts+1 WHERE id=$1",
        [run.id],
      );
      const state = await graph.getState(graphConfig);
      await graph.invoke(
        state.next?.length
          ? null
          : {
              run_id: run.id,
              job: run.job_snapshot,
              candidates,
              corrections: 0,
            },
        graphConfig,
      );
    }
  } else if (task.kind === "erase") {
    const { rows: resumes } = await pool.query(
      "SELECT id,file_path FROM resumes WHERE candidate_id=$1 AND workspace_id=$2",
      [task.entity_id, task.workspace_id],
    );
    const { rows: indexes } = await pool.query(
      "SELECT collection_name FROM index_versions WHERE workspace_id=$1",
      [task.workspace_id],
    );
    for (const resume of resumes) {
      for (const index of indexes)
        await store.deleteByResumeId(index.collection_name, resume.id);
      if (resume.file_path)
        await unlink(resume.file_path).catch((e) => {
          if (e.code !== "ENOENT") throw e;
        });
      await pool.query("DELETE FROM vector_refs WHERE resume_id=$1", [
        resume.id,
      ]);
      await pool.query(
        "UPDATE resumes SET file_path=NULL,document=NULL,content_hash='erased-'||id::text WHERE id=$1",
        [resume.id],
      );
    }
    const { rows: runs } = await pool.query(
      "SELECT id FROM workflow_runs WHERE workspace_id=$1",
      [task.workspace_id],
    );
    for (const run of runs) await saver.deleteThread(run.id);
    await pool.query(
      "UPDATE approvals SET reason=$1,review_reason=CASE WHEN review_reason IS NULL THEN NULL ELSE $1 END WHERE candidate_id=$2",
      ["Erased candidate data", task.entity_id],
    );
  }
}
console.log("ATS worker started");
while (!stopped) {
  await pool.query(
    "UPDATE tasks SET status='pending',locked_at=NULL WHERE status='running' AND locked_at<now()-interval '20 minutes'",
  );
  const task = await transaction(pool, async (db) => {
    const {
      rows: [row],
    } = await db.query(
      "SELECT * FROM tasks WHERE status='pending' AND available_at<=now() ORDER BY CASE WHEN kind='erase' THEN 0 ELSE 1 END,created_at FOR UPDATE SKIP LOCKED LIMIT 1",
    );
    if (!row) return;
    await db.query(
      "UPDATE tasks SET status='running',attempts=attempts+1,locked_at=now() WHERE id=$1",
      [row.id],
    );
    return row;
  });
  if (!task) {
    await pause(1000);
    continue;
  }
  const lock = await pool.connect();
  try {
    await lock.query("SELECT pg_advisory_lock(hashtext($1))", [
      task.workspace_id,
    ]);
    await perform(task);
    await pool.query(
      "UPDATE tasks SET status='done',error_code=NULL WHERE id=$1",
      [task.id],
    );
  } catch (error) {
    const final = task.attempts >= 2;
    const code = /^[A-Z_]{3,60}$/.test(error.message)
      ? error.message
      : "TASK_FAILED";
    await pool.query(
      "UPDATE tasks SET status=$1,error_code=$2,available_at=now()+interval '30 seconds' WHERE id=$3",
      [final ? "failed" : "pending", code, task.id],
    );
    if (final && ["ingest", "index"].includes(task.kind))
      await pool.query(
        "UPDATE resumes SET status='failed',error_code=$1 WHERE id=$2 AND status!='deleted'",
        [code, task.entity_id],
      );
    if (final && task.kind === "run")
      await pool.query(
        "UPDATE workflow_runs SET status='failed',error_code=$1 WHERE id=$2 AND status!='invalidated'",
        [code, task.entity_id],
      );
    if (final && task.kind === "extract_job")
      await pool.query(
        "UPDATE jobs SET extraction_status='failed' WHERE id=$1",
        [task.entity_id],
      );
    console.error(
      JSON.stringify({ task_id: task.id, kind: task.kind, error: code }),
    );
  } finally {
    await lock.query("SELECT pg_advisory_unlock(hashtext($1))", [
      task.workspace_id,
    ]);
    lock.release();
  }
}
await pool.end();
