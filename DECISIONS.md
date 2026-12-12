# Architecture decisions

- PostgreSQL is the relational source of truth; Chroma stores explicit vectors and identifiers only. No pgvector.
- Use a durable database task queue for ingestion and workflow requests. No claim of cross-store atomicity.
- Credentials are provisioned locally; no default passwords. JWT cookies are HTTP-only, SameSite strict; mutation requests require an exact configured Origin and session-bound CSRF token.
- Database roles are enforced in API middleware and user status is reloaded on every authenticated request.
- Deterministic retrieval and evidence validation remain separate from local inference. No automatic cloud fallback.
- Evidence confidence is not invented. Exact-match extraction records its method; statistical confidence stays null until calibrated.
- Scores describe document-to-job match, not future performance. No automatic rejection or offer.
- Native services stay on loopback. Existing PostgreSQL service is not modified.
- Missing original PDF and independent reviewer annotations remain external requirements.

The default extractor uses rules pending Ollama installation. Human confirmation is required after each extraction. Scoring excludes ambiguity notes and uses original source offsets for retained passages. Browser tests provision and remove isolated synthetic workspaces. The synthetic study cannot demonstrate significance because four of five baseline queries already have perfect nDCG.
