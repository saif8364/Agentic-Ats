# Python edition requirements and verification

Source is the three-page Advanced Agentic ATS Semester Project brief v1.0. API refers to test_full in test_ats.py. Browser refers to browser_test.py and smoke.mjs. Benchmark refers to evaluate.py and benchmark/results.json. Each row names an executable check or a manual verification step. Manual checks are not claims of a passing automated test.

| ID | Scope | Implementation | Check |
|---|---|---|---|
| FR01 | Sign in and revoke sessions | app, store | API |
| FR02 | Create and select a role | jobs, dashboard | Browser |
| FR03 | Draft normalized skills and years | engine.extract | test_bias, Browser |
| FR04 | Human-reviewed weights and criteria | app.save | Browser, manually try weights totaling 99 |
| FR05 | Upload PDF and DOCX with original names | app.upload | API |
| FR06 | OCR fallback for scans | engine.parse | Benchmark scan slice |
| FR07 | Document locations and provenance | engine.parse | Browser inspect, API |
| FR08 | Rank a chosen subset against one role | app.rank | API, Browser |
| FR09 | Retrieve using BM25 | engine.bm25 | Benchmark |
| FR10 | Dense retrieval with versioned embeddings | engine.dense | API, Benchmark |
| FR11 | Reciprocal rank fusion | engine.fuse | Benchmark |
| FR12 | Rerank at most 50 candidates | engine.rerank | Benchmark, inspect cap in code |
| FR13 | Weighted subscores and gaps | engine.score | Browser |
| FR14 | Verify evidence and identify models | workflow.critic | API |
| FR15 | Download originals and Word explanations | app.original, app.report | API |
| FR16 | Compare candidates and inspect traces | runs | Browser |
| FR17 | List models and performance | app.models | API, Browser |
| FR18 | Require human approval for all proposals | app.review | API |
| FR19 | Audit, delete and expire records | tasks.clean, tasks.expire | API, Browser |
| FR20 | Pool variants and evaluate grades | evaluate | test_metrics, Benchmark, independent labels pending |
| NFR01 | Workspace isolation | store, session | API foreign account |
| NFR02 | Restrict mutations to trusted sessions | guard, current | API wrong Origin and CSRF |
| NFR03 | Limit request bursts and queued retries | guard, tasks | Inspect configured limits and manual 429 check |
| NFR04 | Recover interrupted graph stages | workflow.execute | test_recovery |
| NFR05 | Bound graph execution | workflow.TOOLS | API trace length, code cap |
| NFR06 | Exclude sensitive and adversarial lines | engine.parse | test_bias, test_injection |
| NFR07 | Offline fallback for missing reranker | engine.rerank | test_local_fallback |
| NFR08 | Mobile and keyboard navigation | static | Browser width and Escape |
| NFR09 | Measure p95 and API cost | engine.LAT | Benchmark |
| NFR10 | Significant 10% nDCG uplift | evaluate.paired | Benchmark failed target |

The individual contribution record, independent labels, measured demographic fairness and production readiness are open. See REPORT.md for limitations.
