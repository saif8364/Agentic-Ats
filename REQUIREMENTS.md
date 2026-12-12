# Requirements traceability

Source references are sections of project.md; original semester PDF unavailable. Status P = pending, I = partial implementation or incomplete verification, V = verified by the named executed checks. TEST_RESULTS.md controls verification claims.

| ID | Requirement / acceptance criterion | Module | Test / quality gate | Source | Status |
|---|---|---|---|---|---|
| FR-001 | Provision users with hashed passwords and roles | auth, seed | auth integration | 6 | I |
| FR-002 | Login/logout with expiration and revoked sessions | auth | session tests | 6 | I |
| FR-003 | Create/edit/archive workspace-owned jobs | jobs | job integration | 7 | I |
| FR-004 | Extract and human-correct structured requirements | jobs, models | extraction tests | 7 | I |
| FR-005 | Bulk PDF/DOCX uploads with size/signature validation | ingestion | upload tests | 8 | I |
| FR-006 | Parse PDF/DOCX with page/paragraph provenance | ingestion | document fixtures | 8 | V |
| FR-007 | OCR scanned pages with cached language assets | ingestion | scan fixture | 8 | V |
| FR-008 | Normalize skills/dates, detect duplicates and retry failures | ingestion | normalization tests | 8 | I |
| FR-009 | Compute actual configurable BM25 | retrieval | hand-calculated scores | 9 | V |
| FR-010 | Local model embeddings and Chroma cosine retrieval | models, vector-store | live Chroma roundtrip | 9 | V |
| FR-011 | Candidate-level RRF with component provenance | retrieval | fusion tests | 9 | V |
| FR-012 | Rerank shortlist and calculate weighted subscores | ranking | scoring tests | 10 | V |
| FR-013 | Validate spans and flag missing must-haves | ranking | evidence tests | 14 | I |
| FR-014 | Distinct LangGraph agents and conditional edges | graph | graph tests | 11–12 | V |
| FR-015 | Persist checkpoints, interrupt/resume and recover | graph | restart test | 12 | V |
| FR-016 | Schema-validated tools with permissions and timeouts | tools | registry tests | 13 | I |
| FR-017 | Model registry and truthful model cards | models | API tests | 15 | I |
| FR-018 | Versioned validated API, 202 tasks and polling | routes | Supertest | 17 | I |
| FR-019 | Recruiter dashboard, jobs, uploads and workflow monitor | frontend | Playwright | 18 | V |
| FR-020 | Ranked evidence and candidate comparison | frontend | recruiter journey | 18 | V |
| FR-021 | Transactional authorized decisions with reasons and audits | approvals | approval bypass tests | 19 | V |
| FR-022 | Candidate erasure across files, vectors and checkpoints | privacy | deletion/retrieval tests | 20 | I |
| FR-023 | Retention settings and deletion status | privacy | retention tests | 20 | I |
| FR-024 | 50-resume parsing golden set and extraction evaluation | evaluation | parsing report | 21 | V |
| FR-025 | Four ablations on identical query/qrel sets | evaluation | ablation report | 21 | V |
| FR-026 | Recall, nDCG, MRR, bootstrap and paired significance | evaluation | metric tests | 21 | V |
| FR-027 | Independent annotations, agreement and adjudication | evaluation | human review exports | 21 | P |
| FR-028 | Reproducible seeded offline execution | scripts | network-disabled journey | 22 | I |
| FR-029 | Durable indexing/deletion outbox and validated rebuild | workers | fault injection | 9 | I |
| FR-030 | OpenAPI 3.1 and Swagger UI | docs/api | schema validation | 17 | I |
| NFR-001 | Strict workspace ownership in every API/retrieval | middleware | isolation tests | 6,9,20 | I |
| NFR-002 | No protected characteristics in ranking input | security | counterfactual tests | 20 | I |
| NFR-003 | Untrusted documents cannot execute tools/instructions | security | injection tests | 20 | I |
| NFR-004 | Secure cookies, CSRF, rate limits and parameterized SQL | middleware | security tests | 20 | I |
| NFR-005 | Every claim has valid evidence; missing is unknown | ranking | adversarial spans | 14 | I |
| NFR-006 | Bounded retries, timeouts, iterations and calls | workers, graph | failure tests | 12 | I |
| NFR-007 | Loopback services and persistent native storage | scripts | service/restart tests | 2 | I |
| NFR-008 | Keyboard navigation, contrast and responsive UI | frontend | accessibility checks | 18 | I |
| NFR-009 | Structured logs exclude PII/secrets | config | logging inspection | 20 | I |
| NFR-010 | Actual latency/cost and reproducible seeds | evaluation | performance report | 21 | I |
| NFR-011 | >=10% relative nDCG uplift with significance | evaluation | held-out human qrels | 21 | P |
| NFR-012 | Backup/recovery and clean native installation | docs | restore rehearsal | 2,26 | P |
| NFR-013 | Report/rubric/demo/contributions grounded in evidence | docs/report | human presentation | 25–26 | I |

No synthetic results establish the final quality gates. All ten rubric categories are tracked in docs/RUBRIC_COMPLIANCE.md.
