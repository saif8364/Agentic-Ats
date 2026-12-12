# System architecture

Browser (HTML/CSS/ES modules) → Express (authentication, validation, workspace boundaries) → PostgreSQL (records, tasks, audit and checkpoints).

Worker → PDF.js/Mammoth/Tesseract → normalized evidence → local Transformers embeddings → Chroma (minimal IDs only).

LangGraph: planner → reviewed job requirements → hybrid retrieval → reranking → evidence critic → compliance → human-review interrupt → authenticated decision → audit.

Index writes are retried through an outbox. Relational deletion immediately excludes candidates; vector deletion completes asynchronously. Never represent these stores as one atomic transaction.

Authentication uses JWT session identifiers plus database sessions for revocation. Resource access always scopes by workspace ID from the authenticated user, never by a client-supplied workspace.

Model inputs must be restricted to job-relevant evidence. Generated quotations must be validated against original document text before display.
