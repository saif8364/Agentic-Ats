# Recruitment decision support — development report

Recruiters review job criteria, upload evidence, and inspect how a shortlist was produced. The service records human decisions. It has no external hiring or notification integration.

## System and storage

```mermaid
flowchart LR
 Browser --> Express --> PostgreSQL
 Worker --> PostgreSQL
 Worker --> Parser --> Transformers --> Chroma
 Worker --> LangGraph --> PostgreSQL
```

```mermaid
erDiagram
 workspaces ||--o{ users : contains
 users ||--o{ sessions : opens
 workspaces ||--o{ candidates : owns
 candidates ||--o{ resumes : supplies
 resumes ||--o{ vector_refs : maps
 index_versions ||--o{ vector_refs : contains
 jobs ||--o{ workflow_runs : snapshots
 workflow_runs ||--o{ agent_traces : records
 workflow_runs ||--o{ approvals : receives
 candidates ||--o{ approvals : concerns
 users ||--o{ audit_logs : generates
```

```mermaid
flowchart TD
 Planner --> ValidateReviewedJob --> Retriever --> Ranker --> Critic
 Critic -->|invalid spans| Correction --> Critic
 Critic -->|verified| Compliance --> Publish --> Interrupt
 Interrupt -->|persisted reviewer decision| Resume --> End
```

The worker persists graph checkpoints by run ID. The job draft extractor runs separately before human review. The graph validates the reviewed snapshot. It invokes search_bm25, search_dense, fuse_rankings and rerank_candidates through the registry. The critic drops unsupported items in a bounded correction pass. Approval writes and audit records share a SQL transaction. A queued worker task verifies the persisted decision before resuming the graph.

## Ranking design

For distinct query terms, BM25 sums log(1 + (N − df + 0.5)/(df + 0.5)) × tf × (k1 + 1)/(tf + k1 × (1 − b + b × length/averageLength)). k1 = 1.2 limits term repetition. b = 0.75 partially normalizes document length. Dense retrieval takes the lowest cosine distance per candidate, with similarity 1 − distance. RRF sums 1/(60 + one-based rank) across lists. It permits different underlying score scales.

Chroma stores explicit vectors with workspace, candidate, resume, chunk, model and index identifiers. The identifier hashes index, resume and chunk IDs. A PostgreSQL task tracks indexing. A replacement collection is published after count validation. Count checks alone cannot establish identity of every vector. Cross-store writes can fail independently.

The top 50 receive a weighted match score. Default weights are 35 for required skills, 25 for explicit experience, 15 for preferences, 15 for the strongest cross-encoder passage and 10 for qualifications. Missing evidence and unspecified criteria contribute zero. This can limit achievable totals. Do not compare scores between different jobs. The semantic sigmoid is uncalibrated. A reviewer should check the underlying text, especially negations and unrelated experience.

## Findings and limits

Five synthetic jobs shared 50 synthetic documents. Recall@50 and MRR were 1 for all variants. With K equal to corpus size, recall has little discriminatory power. BM25 mean nDCG@10 was 0.91994. Dense, hybrid and reranked variants reached 1. The only improvement was for Data analyst, which rose from 0.59969. Reranking added no measured gain over dense retrieval here. Even a perfect ranking cannot improve this baseline by 10%. Keep the result and separately collect harder, independently judged queries with more candidates than K. The development ablation uses full documents for dense retrieval while the application uses chunks.

## Viva preparation

- Why use fusion? Lexical matching preserves exact skills while dense retrieval captures semantic relationships. Reciprocal ranks avoid equating incompatible score scales.
- What survives a crash? PostgreSQL stores tasks and checkpoints. Stale tasks are reclaimed. Repeated external writes require stable IDs and reconciliation.
- Why require review? Skill mentions alone cannot establish competence. The reviewer must evaluate evidence, uncertainty and omissions.
- What evidence would change the conclusion? Independent grades and a held-out paired comparison with confidence intervals and materially different queries.

## Contribution record

| Contributor | Work performed | Commit or artifact | Verification | Reviewer |
|---|---|---|---|---|

Each contributor should supply their own evidence before submission.
