# Implementation plan

Source: project.md. The separately named semester-project PDF was not supplied.

1. Extract requirements and architecture; preserve honest verification gates.
2. Build Express foundation, migrations, account provisioning, cookie authentication and workspace authorization.
3. Add asynchronous PDF/DOCX ingestion, OCR, provenance and normalization.
4. Implement BM25, explicit local embeddings, Chroma isolation and RRF.
5. Implement reranking, evidence-linked decomposed scores and missing requirements.
6. Build LangGraph workflow, registered tools, checkpoints and bounded execution.
7. Implement transactional approval, audit and durable erasure.
8. Connect vanilla recruiter screens to real endpoints.
9. Implement reproducible metrics, annotation exports and four ablations.
10. Execute integration/browser/offline verification and prepare final deliverables.

Each phase requires relevant tests. Service-dependent verification must not be replaced by mocks and called complete.
