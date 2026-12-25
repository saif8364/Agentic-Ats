# Implementation checkpoint - 2026-12-12

The native Windows application runs with PostgreSQL 18, Chroma 1.5.5, Node 24, cached MiniLM embeddings and a local cross encoder. The supplied connection and generated login remain private in .env. The separately named semester PDF was unavailable. project.md is the working brief.

Implemented the Express API, database migrations, controlled provisioning, audited sessions and decisions, PDF/DOCX and scanned ingestion, retrieval, LangGraph workflow, worker, recruiter pages and synthetic evaluation. The latest work connected job draft extraction and correction to the browser, guarded against stale updates, made CSRF stable across tabs, isolated browser fixtures, excluded review notes and personal lines from scoring, and fixed partial word matches. Restart a previous deployment and sign in again after the CSRF change. Rebuild older indexes to apply updated redaction.

Read README.md for commands, TEST_RESULTS.md for checks and docs/RUBRIC_COMPLIANCE.md for open gates. Next priorities are richer structured extraction, retention and account controls, comprehensive tool registration, model provenance, fault recovery, broader UI and fairness testing and independent judgments. Native Ollama is unavailable on this installation. A clean restore and fully disconnected demonstration remain unverified. No release tag, human contributions or video claimed.

## Navigation update
Replaced corrupted glyphs with local SVG icons, simplified navigation and account controls, and added a mobile menu. Workflow review now shows a single status and polls only active runs.

## Guided ranking and downloads
Applied migration 003. The dashboard supports creating or selecting a job, uploading and selecting resumes, tracking processing, and ranking only the selected IDs. Names stay separate from scoring and are cleared on erasure. Results offer original documents and a Word explanation from the saved job and ranking. Re-uploading identical bytes can restore a missing legacy filename. Existing names take precedence for duplicates.

## Dashboard cleanup

Applied migration 004 and exported the API schema. Overview supports searchable bulk deletion. Jobs, Rankings and Resumes support single-item deletion. Workspace checks, preview validation, withdrawal of pending proposals and retention of reviewed decisions are in place. Candidate erasure now removes affected runs and their checkpoints transactionally. File and vector cleanup still uses worker tasks. Legacy unscoped rankings are included on erasure.

## Local sign-in on 2026-12-20
Loopback origins can use localhost, IPv4 or IPv6 loopback with the configured scheme and port. Other origins remain restricted. Added browser startup guidance. Verified admin sign-in and sign-out on localhost and 127.0.0.1.

## Python edition on 2026-12-20

Added agentic-ats-py per the separate Python request and three-page semester brief. The original application remains separate. The new FastAPI dashboard uses port 8100 and schema ats_py. It combines local document readers and OCR, ONNX encoders, Chroma retrieval, a six-stage LangGraph workflow, PostgreSQL checkpoints, approvals, reports, cleanup, retention and a benchmark. The private Python configuration reuses the existing database URL and initial seed credentials. The Python build needs no Ollama or model switcher. See agentic-ats-py/README.md, REPORT.md, REQUIREMENTS.md and the eight-minute synthetic demonstration. Outstanding items include genuine job queries, two independent human ratings, the significant uplift gate, score calibration, population-level fairness and actual team contribution records.

## Express startup on 2026-12-25
Voltius was listening on 127.0.0.1 port 3000. Configured the private ATS environment for 3100. The Express 5 listen callback now reports binding errors with a nonzero exit. Readiness and browser checks follow APP_ORIGIN.
