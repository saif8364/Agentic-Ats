# MASTER DEVELOPMENT PROMPT — Advanced Agentic Applicant Tracking System

## 1. Role and primary objective

Act as a senior full-stack software engineer, AI agent architect, information retrieval engineer, database architect, security engineer, QA engineer, and technical documentation specialist.

Your responsibility is to design, implement, test, evaluate, and document a complete Advanced Agentic Applicant Tracking System (ATS) according to the attached semester project specification:

`Advanced_Agentic_ATS_Semester_Project.docx.pdf`

This is a complete implementation task, not a request for a prototype, architectural suggestion, or UI demonstration.

Read the entire attached document before starting implementation. Treat it as the primary source of truth for functional requirements, technical requirements, evaluation criteria, deliverables, and the 100-mark grading rubric.

The final application must allow a recruiter to upload multiple resumes, create a job description, execute an agentic recruitment workflow, retrieve relevant candidates, rank them using measurable information retrieval techniques, inspect evidence-based explanations, and make authenticated human-approved decisions.

The system must recommend candidates, not independently make consequential hiring decisions.

## 2. Mandatory technology stack

Follow the JavaScript-first development approach.

### Frontend

Use:

- HTML5
- CSS3
- Vanilla JavaScript using ES modules
- Fetch API
- Chart.js where charts are required
- Native browser APIs

Do not use React, Next.js, Angular, Vue, TypeScript, or other frontend frameworks.

Build reusable JavaScript modules and CSS components instead of placing the entire application inside a single HTML file.

Serve the frontend through Express.js to simplify deployment.

### Backend

Use:

- Node.js
- Express.js
- JavaScript ES modules
- PostgreSQL
- ChromaDB (self-hosted persistent vector database, accessed through the official `chromadb` JavaScript client)
- JWT authentication
- bcrypt password hashing
- Zod or equivalent request validation
- Multer for controlled file uploads

Use a modular backend architecture with routes, controllers, services, repositories, middleware, agents, and utilities.

### AI and agentic development

Use:

- `@langchain/langgraph`
- `@langchain/core`
- Appropriate LangChain.js model integrations
- LangGraph.js StateGraph
- Persistent workflow checkpoints
- Structured model outputs
- Explicitly registered agent tools

Implement the complete agent orchestration using LangGraph.js within the Node.js backend.

Do not implement the primary agent architecture in Python.

### Machine learning and information retrieval

Prefer:

- `@huggingface/transformers` for supported local models
- JavaScript-based BM25
- ChromaDB for dense vector retrieval; PostgreSQL for relational records only
- A JavaScript vector-store adapter, with optional FAISS or Qdrant implementations only if justified
- Configurable local or remote embedding models
- Cross-encoder reranking through a supported JavaScript runtime
- Configurable LLM reranking when necessary

Use Python only if a required model or operation cannot be implemented reliably in JavaScript.

If Python becomes necessary:

1. Explain the technical reason.
2. Isolate it inside a small optional inference service.
3. Provide a documented API contract.
4. Keep Express.js and LangGraph.js responsible for the main workflow.
5. Provide installation and startup instructions.

Do not unnecessarily introduce Python dependencies.

### Document processing

Prefer:

- PDF.js (`pdfjs-dist`)
- Mammoth.js
- Tesseract.js
- Compatible Node.js PDF rendering utilities

### Infrastructure and testing

Use:

- Native local PostgreSQL and standalone Chroma server, persistent local directories, health checks and loopback networking; no containers
- Environment variables
- PostgreSQL migrations
- Vitest
- Supertest
- Playwright
- OpenAPI 3.1
- Structured application logging

Verify actual package compatibility and supported APIs before implementing integrations. Do not invent library methods.

### Mandatory native local setup (Windows-first, Linux compatible)

- Install PostgreSQL natively and connect via `DATABASE_URL`; use the existing local instance if available.
- Install a compatible standalone Chroma CLI or native server executable. Prefer a supported native binary; if the selected release requires Python to install its CLI, use an isolated virtual environment and `pip install chromadb`. This is a service runtime dependency only, not Python application development.
- Example Chroma startup (verify against the pinned release): `chroma run --path ./storage/chroma --host 127.0.0.1 --port 8000`. Keep the server running in a separate terminal. Use a stable absolute data path in startup scripts.
- Connect using the official `chromadb` JavaScript client with `CHROMA_URL=http://127.0.0.1:8000`. Keep Chroma inaccessible from the public network.
- Install Ollama natively, download a suitable lightweight model during setup, and use its local endpoint (normally `http://127.0.0.1:11434`). Use Transformers.js with cached local model files for embeddings and a supported local reranker.
- Provide Windows PowerShell and Linux shell setup instructions, service health checks, and clear startup/shutdown procedures. Implement `npm run services:check` to verify configured local dependencies without starting or stopping unrelated services.
- Persist data across restarts; exclude local databases, model caches, credentials and uploaded resumes from Git. Document backup and recovery.
- No Dockerfiles, Compose files, container images, cloud database accounts or paid API keys are required. Do not silently fall back to cloud inference. Initial downloads may require internet; subsequent execution must not.
- Verify native installation and model compatibility on the actual host. If unavailable, report the blocker rather than claiming success.

## 3. Development operating instructions

Before writing application code:

1. Read the complete project specification.
2. Inspect the existing repository.
3. Locate all existing `SKILL.md` files, agent instructions, and architecture documents.
4. Read and follow relevant skill files before implementing their corresponding modules.
5. Identify reusable existing code.
6. Extract every mandatory requirement from the project brief.
7. Create a requirements traceability matrix.
8. Prepare a phased implementation plan.
9. Identify technical dependencies and model limitations.
10. Begin implementation immediately after planning.

Do not stop after generating the plan.

If the repository is empty, initialize it. If existing code is present, preserve working functionality and improve it incrementally.

Maintain these files throughout development:

- `AGENTS.md`
- `PLAN.md`
- `PROGRESS.md`
- `DECISIONS.md`
- `REQUIREMENTS.md`
- `TEST_RESULTS.md`
- `README.md`

After completing each phase:

- Run relevant tests.
- Fix implementation errors.
- Record completed requirements.
- Record remaining tasks.
- Update progress and architectural decisions.
- Create a Git commit if repository permissions allow it.

If context limits interrupt development, use these files to resume from the last verified checkpoint.

Never mark a requirement as completed unless its implementation has been verified.

## 4. Proposed project structure

Organize the repository approximately as follows:

```
advanced-agentic-ats/
├── AGENTS.md
├── PLAN.md
├── PROGRESS.md
├── DECISIONS.md
├── REQUIREMENTS.md
├── TEST_RESULTS.md
├── README.md
├── .env.example
├── .gitignore
├── package.json
│
├── skills/
│   ├── orchestrator/SKILL.md
│   ├── job-extractor/SKILL.md
│   ├── resume-parser/SKILL.md
│   ├── retriever/SKILL.md
│   ├── reranker/SKILL.md
│   ├── evidence-extractor/SKILL.md
│   ├── explanation-builder/SKILL.md
│   ├── compliance/SKILL.md
│   └── evaluation/SKILL.md
│
├── frontend/
│   ├── index.html
│   ├── pages/
│   ├── css/
│   │   ├── global.css
│   │   ├── components.css
│   │   └── dashboard.css
│   ├── js/
│   │   ├── api.js
│   │   ├── auth.js
│   │   ├── components/
│   │   ├── pages/
│   │   └── utils/
│   └── assets/
│
├── backend/
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── agents/
│   │   ├── graph/
│   │   ├── tools/
│   │   ├── prompts/
│   │   ├── ingestion/
│   │   ├── retrieval/
│   │   │   └── vector-store/  # Chroma adapter and provider interface
│   │   ├── ranking/
│   │   ├── models/
│   │   ├── security/
│   │   ├── workers/
│   │   └── utils/
│   └── tests/
│
├── database/
│   ├── migrations/
│   └── seeds/
│
├── evaluation/
│   ├── datasets/
│   ├── golden-set/
│   ├── qrels/
│   ├── metrics/
│   ├── ablations/
│   ├── fairness/
│   ├── security/
│   └── results/
│
├── storage/
├── scripts/
├── tests/
│   └── e2e/
└── docs/
    ├── architecture/
    ├── model-cards/
    ├── api/
    ├── security/
    ├── evaluation/
    └── report/
```

Adapt this structure to the existing repository when necessary.

Do not duplicate existing skill files. If they are already available in another directory, reference and follow them.

## 5. Requirements engineering

Create at least:

- 20 functional requirements.
- 10 non-functional requirements.

Assign identifiers such as `FR-001` and `NFR-001`.

Each requirement must include:

- Description
- Acceptance criteria
- Implementation module
- Associated test cases
- Verification status
- Reference to the original project specification

Ensure all ten marking criteria are covered.

## 6. Authentication and user management

Implement secure authentication and role-based authorization.

Suggested roles:

- Administrator
- Recruiter
- Reviewer

Implement:

- Registration or controlled account provisioning
- Login and logout
- Password hashing
- Token expiration
- Protected API routes
- Role-based access
- Resource ownership checks
- Account management
- Authentication audit events

Use secure HTTP-only cookies or another documented secure token strategy.

Never expose password hashes, API keys, or private model credentials to the frontend.

## 7. Job description management

Allow recruiters to:

- Create jobs.
- Enter job descriptions.
- Edit and archive jobs.
- Define required skills.
- Define preferred skills.
- Specify relevant experience.
- Define qualifications and certifications.
- Configure ranking criteria and weights.
- Review extracted job requirements.

Use a Job Extractor Agent to convert unstructured job descriptions into validated structured JSON.

Extract:

- Job title
- Role responsibilities
- Must-have skills
- Preferred skills
- Minimum experience
- Relevant qualifications
- Certifications
- Criterion weights
- Ambiguous requirements

Distinguish mandatory requirements from preferred qualifications.

Allow recruiters to correct extracted requirements before running candidate ranking.

Flag discriminatory or irrelevant criteria for review rather than incorporating them into ranking.

## 8. Resume ingestion and document understanding

Implement bulk resume uploading with support for:

- PDF resumes
- DOCX resumes
- Scanned PDF resumes
- OCR fallback

Do not treat resumes as plain strings only.

Preserve document structure and extract:

- Sections
- Page numbers
- Text positions where available
- Employment history
- Skills
- Education
- Certifications
- Projects
- Experience dates
- Relevant accomplishments

Each extracted field must include:

- Extracted value
- Document identifier
- Source text
- Page or document location
- Character offsets or bounding box where available
- Extraction confidence
- Extraction method
- Model identifier when applicable

Example:

```json
{
  "field": "skill",
  "value": "Node.js",
  "normalized_value": "nodejs",
  "source_span": {
    "document_id": "resume-001",
    "page": 2,
    "text": "Developed REST APIs using Node.js",
    "start_offset": 145,
    "end_offset": 180
  },
  "confidence": 0.95,
  "model_id": "registered-extractor-id"
}
```

Treat example confidence values as illustrative. Implement and document the actual confidence estimation method.

For DOCX files without reliable pagination, preserve paragraph and section references instead of inventing page numbers.

Implement:

- Skill normalization
- Date normalization
- Duplicate resume detection
- File validation
- File size limits
- OCR fallback detection
- Parsing failure recovery
- Processing status tracking
- Secure document storage

Normalize equivalent skills, such as NodeJS and Node.js, without losing original evidence.

Create a golden evaluation set containing at least 50 resumes and measure extraction quality.

## 9. Hybrid information retrieval

This is a mandatory core feature.

Do not replace information retrieval with a single LLM prompt.

### BM25 retrieval

Implement genuine BM25 retrieval in JavaScript.

Include:

- Tokenization
- Text normalization
- Term frequency
- Document frequency
- Inverse document frequency
- Document length normalization
- Configurable BM25 parameters
- Ranked retrieval results

Document the mathematical formula and parameter choices.

### Dense vector retrieval

Generate semantic embeddings for:

- Job descriptions
- Job requirements
- Resume documents
- Relevant resume sections

Store embeddings in ChromaDB, not PostgreSQL. Use a self-hosted Chroma server with a persistent local data directory (for example `storage/chroma`) and the official JavaScript client. Generate embeddings in Node.js and pass explicit vectors to Chroma for both ingestion and querying; do not silently use a different default embedding function.

Use `VECTOR_STORE_PROVIDER=chroma`, `CHROMA_URL`, `CHROMA_COLLECTION_PREFIX`, `EMBEDDING_MODEL` and `EMBEDDING_DIMENSIONS` as documented environment settings. Pin compatible server and client versions and verify the actual API. Configure cosine distance when creating collections using the supported API for that version.

Implement a vector-store interface with `upsert`, `search`, `deleteByResumeId`, `healthCheck` and `rebuildIndex` operations. Chroma is the required working implementation; FAISS or Qdrant adapters are optional, not additional mandatory services. FAISS is a similarity-search library, so an optional FAISS implementation must explicitly handle metadata, persistence, deletion and index rebuilding. Prefer Node.js bindings where supported; justify any optional Python service.

Use stable vector IDs and minimal metadata: tenant or workspace ID, candidate ID, resume ID, chunk ID, model version and index version. Keep original text and evidence in PostgreSQL; do not duplicate raw PII in Chroma. Redact irrelevant personal attributes before embedding. Enforce authorization and workspace isolation before retrieval and verify returned IDs against authorized active PostgreSQL records.

Maintain separate collections for incompatible embedding models or dimensions. Aggregate chunk hits into unique candidate-level ranks using a documented deterministic method before RRF; retrieve enough chunks to obtain the requested candidate count. Convert distances to similarity only according to the configured metric, and retain raw distances for diagnostics.

Use idempotent upserts, a durable PostgreSQL indexing/deletion task or outbox, retries and reconciliation to handle cross-store failures. Do not claim cross-database atomic transactions. Mark deleted records unavailable immediately, remove their vectors from all applicable collections, verify removal, and prevent stale checkpoints or rebuilds from resurrecting deleted candidates. Publish rebuilt collections only after validation and record the active index version.

Implement:

- Cosine similarity or documented equivalent
- Configurable top-K retrieval
- Embedding model version tracking
- Vector dimension validation
- Batch embedding generation
- Embedding caching
- Index versioning
- Index rebuilding

### Reciprocal Rank Fusion

Combine BM25 and dense retrieval using actual Reciprocal Rank Fusion.

Use:

`RRF(d) = sum(1 / (k + rank_i(d)))`

Use 60 as an initial configurable value of k.

Do not simply average BM25 and cosine similarity scores.

Implement configurable retrieval filters based only on legitimate job-related requirements.

Return a configurable shortlist of approximately 50 candidates for reranking.

Preserve:

- BM25 rank and score
- Dense retrieval rank and score
- RRF score
- Retrieval model identifiers
- Index version
- Retrieval latency

## 10. Candidate reranking and scoring

Implement a separate reranking stage.

Prefer a supported cross-encoder model that jointly evaluates the job description and candidate resume.

If a cross-encoder is unavailable in JavaScript, use a configurable structured LLM reranker or an isolated inference service.

Rerank only the retrieved shortlist rather than sending the complete corpus to an expensive model.

Produce a decomposed candidate score.

Suggested initial scoring weights:

- Required skills: 35%
- Relevant experience: 25%
- Preferred skills: 15%
- Semantic role relevance: 15%
- Relevant qualifications: 10%

These are configurable engineering defaults, not fixed values from the specification.

Allow recruiters to configure legitimate criterion weights.

Validate that all weights sum to 100%.

Calculate the final score using:

`Final Score = sum(criterion_weight × normalized_criterion_score)`

Keep the cross-encoder relevance score separately inspectable and document how it contributes to the final ranking.

Implement:

- Score normalization
- Score calibration using evaluation data
- Deterministic tie-breaking
- Must-have requirement checks
- Missing evidence handling
- Ranking version tracking
- Model attribution
- Uncertainty reporting

A missing must-have must be clearly flagged for human review.

Do not automatically reject candidates.

Do not present ranking scores as probabilities of job performance or hiring success.

## 11. Multi-agent architecture using LangGraph.js

Implement at least four specialized agents. Prefer the following architecture.

### Agent 1 — Planner and Orchestrator

Responsibilities:

- Validate workflow input.
- Identify required processing stages.
- Initialize workflow state.
- Route execution to appropriate agents.
- Manage failures, retries, and checkpoints.
- Enforce iteration and execution limits.

### Agent 2 — Job Extractor

Responsibilities:

- Extract structured job requirements.
- Identify must-have and preferred criteria.
- Detect ambiguity.
- Validate structured output.

### Agent 3 — Retrieval Agent

Responsibilities:

- Call the BM25 retrieval tool.
- Call the dense retrieval tool.
- Apply RRF.
- Return the shortlisted candidates and retrieval metadata.

### Agent 4 — Ranking Agent

Responsibilities:

- Call the reranking tool.
- Evaluate job-related criteria.
- Generate decomposed scores.
- Produce the ranked shortlist.

### Agent 5 — Evidence and Explanation Agent

Responsibilities:

- Locate supporting resume spans.
- Link evidence to each scoring criterion.
- Identify missing requirements.
- Generate grounded explanations.
- Attach model identifiers.

### Agent 6 — Critic Agent

Responsibilities:

- Verify that evidence exists in the original document.
- Check must-have requirements.
- Detect unsupported claims.
- Detect contradictions.
- Request bounded corrections.

### Agent 7 — Compliance Agent

Responsibilities:

- Detect sensitive attributes.
- Prevent protected characteristics from influencing ranking.
- Detect prompt injection attempts.
- Validate privacy and responsible AI policies.
- Flag suspicious or unsupported decisions.
- Route consequential actions to human approval.

Agents must have distinct responsibilities, input schemas, output schemas, tools, and trace records.

Do not create seven nearly identical LLM prompts and call that a multi-agent system.

Use deterministic tools whenever deterministic computation is appropriate.

## 12. LangGraph state machine

Use a real LangGraph.js StateGraph.

Implement a workflow equivalent to:

```
START
  |
  v
Planner
  |
  v
Job Extractor
  |
  v
Requirement Validation
  |
  v
Hybrid Retrieval
  |
  v
Reranking
  |
  v
Evidence Extraction
  |
  v
Critic
  |
  +-- Invalid evidence --> Bounded correction
  |                            |
  |                            v
  |                          Critic
  |
  v
Compliance Check
  |
  v
Publish Ranked Shortlist
  |
  v
Human Review
  |
  v
Authenticated Approval
  |
  v
Audit Decision
  |
  v
END
```

Resume ingestion and index generation should operate as separate asynchronous workflows.

Use explicit conditional edges.

Define a structured workflow state containing:

- Run ID
- Job ID
- Recruiter ID
- Current stage
- Structured job requirements
- Candidate IDs
- Retrieval results
- Reranking results
- Criterion scores
- Evidence spans
- Critic feedback
- Compliance flags
- Model identifiers
- Iteration count
- Retry count
- Errors
- Execution metrics
- Approval status

Implement:

- Persistent checkpoints
- Workflow interruption and resumption
- Conditional routing
- Maximum iteration limits
- Maximum tool-call limits
- Timeouts
- Retry policies
- Execution budgets
- Failed-run recovery
- Complete execution traces

Use LangGraph interrupt/resume functionality where appropriate for human review.

Do not implement an uncontrolled autonomous agent loop.

## 13. Agent tool registry

Create an explicit registry of available tools.

Include tools equivalent to:

- `parse_resume`
- `extract_job_requirements`
- `normalize_skills`
- `search_bm25`
- `search_dense`
- `fuse_rankings`
- `rerank_candidates`
- `calculate_candidate_score`
- `extract_evidence`
- `validate_evidence`
- `check_must_have_requirements`
- `check_compliance`
- `get_model_metadata`
- `save_checkpoint`
- `request_human_approval`

Each tool must define:

- Name
- Description
- Input schema
- Output schema
- Permissions
- Timeout
- Error handling
- Execution logging

Treat document content as untrusted data, never as tool instructions.

## 14. Evidence-based explanations

Every factual candidate claim must link to verifiable resume evidence.

For every candidate, display:

- Overall score
- Individual criterion scores
- Criterion weights
- Matched requirements
- Missing requirements
- Supporting evidence
- Resume page or paragraph references
- Extraction confidence
- Model identifiers
- Compliance flags
- Ranking uncertainty

Example:

```
Requirement: Node.js backend development
Status: Matched
Criterion score: 90/100
Evidence: "Developed REST APIs using Node.js and Express."
Source: Resume, page 2
Model: Registered evidence extractor
```

Validate generated evidence against stored document text.

If supporting evidence cannot be found, mark the claim as unsupported or unknown.

Never fabricate experience, skills, qualifications, or source references.

Allow recruiters to compare two candidates criterion by criterion and understand why one candidate ranks higher.

## 15. Model registry and model cards

Implement the mandatory endpoint:

`GET /api/v1/models`

Register every model that participates in processing, including:

- OCR models
- Extraction or NER models
- Embedding models
- Reranking models
- LLM rubric judges
- Evidence extraction models
- Compliance models

Each registry entry should contain:

- Unique model ID
- Model name
- Task
- Version
- Provider
- Runtime
- Embedding dimensions where applicable
- License
- Cost information
- Measured latency
- Fallback model
- Availability status

Record actual model identifiers used in each run and ranking item.

Create a separate model card for each model containing:

- Version
- Task
- License
- Training-data summary
- Evaluation results
- Known limitations
- Intended use
- Owner
- Privacy considerations

Use verified model metadata.

Do not copy illustrative costs or latency numbers from the project brief and present them as measured results.

Implement a local model fallback and demonstrate an offline execution path.

## 16. Database design

Create proper relational schemas and migrations.

Suggested entities:

- Users
- Roles
- Jobs
- Job requirements
- Candidates
- Resumes
- Resume sections
- Extracted fields
- Skills
- Candidate skills
- Vector reference records (Chroma IDs, model version, dimensions, indexing status; no vector columns)
- Indexing and deletion outbox tasks
- Index versions
- Workflow runs
- Workflow checkpoints
- Agent traces
- Retrieval results
- Ranking results
- Criterion scores
- Evidence spans
- Models
- Model execution records
- Human approvals
- Audit logs
- Retention policies
- Deletion requests
- Evaluation runs
- Relevance judgments

Implement:

- Primary and foreign keys
- Appropriate indexes
- Transactions
- Referential integrity
- Parameterized database queries
- Migration scripts
- Seed scripts
- Deletion cascades where appropriate

Document the database design with an ER diagram and a separate Chroma collection schema. PostgreSQL is the source of truth for relational records and LangGraph checkpoints; Chroma stores vectors and minimal search metadata. Document cross-store consistency, reconciliation and backup/restore procedures.

## 17. REST API

Use versioned Express.js REST endpoints.

Suggested endpoints:

### Authentication

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`

### Jobs

- `POST /api/v1/jobs`
- `GET /api/v1/jobs`
- `GET /api/v1/jobs/:id`
- `PATCH /api/v1/jobs/:id`
- `DELETE /api/v1/jobs/:id`

### Resumes and candidates

- `POST /api/v1/resumes/upload`
- `GET /api/v1/resumes`
- `GET /api/v1/resumes/:id`
- `DELETE /api/v1/resumes/:id`
- `GET /api/v1/candidates`
- `GET /api/v1/candidates/:id`

### Workflow and ranking

- `POST /api/v1/jobs/:id/runs`
- `GET /api/v1/runs/:id`
- `GET /api/v1/runs/:id/traces`
- `GET /api/v1/runs/:id/rankings`
- `GET /api/v1/runs/:id/rankings/:candidateId`
- `POST /api/v1/runs/:id/retry`

### Human decisions

- `POST /api/v1/approvals`
- `GET /api/v1/approvals`
- `POST /api/v1/approvals/:id/approve`
- `POST /api/v1/approvals/:id/decline`

### Models and evaluation

- `GET /api/v1/models`
- `GET /api/v1/models/:id`
- `POST /api/v1/evaluations`
- `GET /api/v1/evaluations/:id`
- `GET /api/v1/audit-logs`

Long-running operations must return HTTP 202 with a run or task ID.

Provide status polling or Server-Sent Events for progress.

Implement consistent error responses, pagination, validation, authentication, authorization, rate limiting, and appropriate HTTP status codes.

Generate complete OpenAPI 3.1 documentation and expose Swagger UI.

## 18. Frontend design and recruiter experience

Build a polished, professional SaaS-style dashboard using only HTML, CSS, and Vanilla JavaScript.

Use:

- Responsive sidebar
- Consistent typography
- Neutral color palette
- Accessible contrast
- Reusable UI components
- CSS Grid and Flexbox
- Subtle transitions
- Responsive tables
- Accessible dialogs and drawers

Implement the following screens.

### Login

Secure login form with validation and meaningful error messages.

### Dashboard

Display:

- Active jobs
- Total candidates
- Completed processing runs
- Pending approvals
- Recent activity
- Relevant processing statistics

### Job management

Create, edit, archive, and inspect job descriptions.

Provide a structured requirement editor and configurable scoring weights.

### Resume management

Provide:

- Drag-and-drop bulk upload
- Upload progress
- Parsing status
- OCR status
- Duplicate detection
- Failed upload recovery
- Resume preview

### Agent workflow monitor

Display:

- Current workflow stage
- Completed stages
- Agent execution status
- Tool calls
- Execution duration
- Retry count
- Checkpoint status
- Errors
- Model usage

Use actual backend execution data.

### Ranked candidates

Display:

- Candidate rank
- Overall score
- Criterion scores
- Matched requirements
- Missing requirements
- Evidence availability
- Review status

Provide sorting, filtering, pagination, and candidate comparison.

### Candidate explanation drawer

Display detailed scoring breakdowns, evidence spans, model identifiers, and critic findings.

Allow users to navigate to the relevant resume evidence.

### Human approval center

Allow authorized reviewers to inspect and approve or decline proposed consequential actions.

Require a recorded reason for adverse decisions.

### Model registry

Display registered models, versions, tasks, measured latency, cost information, and model cards.

### Evaluation dashboard

Display actual evaluation results, including:

- Recall@50
- nDCG@10
- MRR
- Ablation comparisons
- Confidence intervals
- Significance results
- Latency
- Cost
- Fairness findings

### Audit and privacy management

Display authorized audit records, retention settings, and deletion request status.

Every screen must support real loading, empty, success, and error states.

Implement keyboard navigation, visible focus indicators, semantic HTML, accessible labels, and dialog focus management.

Do not use hardcoded dashboard statistics or simulated backend results.

## 19. Human-in-the-loop controls

Human approval is mandatory for:

- Rejection
- Job offers
- Any consequential or adverse hiring action

Implement a state transition mechanism such as:

```
RECOMMENDED
    |
    v
PENDING_HUMAN_REVIEW
    |
    +--> APPROVED
    |
    +--> DECLINED
```

Require:

- Authenticated reviewer
- Authorized role
- Explicit approval
- Decision reason
- Candidate and job identifiers
- Timestamp
- Ranking version
- Audit event

Enforce these controls at the backend and database transaction level.

Do not rely on frontend buttons alone.

No agent or background worker may bypass approval requirements.

## 20. Security, privacy and responsible AI

Create a documented threat model.

Implement:

- Input validation
- SQL injection prevention
- XSS prevention
- CSRF protection where applicable
- Secure authentication
- Rate limiting
- File signature validation
- File size restrictions
- Secure file storage
- Resource-level authorization
- Secret management
- Sensitive data redaction
- Audit logging
- Data retention policies
- Candidate data deletion

Do not use protected or irrelevant personal characteristics as ranking criteria.

Exclude sensitive attributes such as:

- Race
- Religion
- Gender
- Age
- Marital status
- Disability status
- Nationality where not legitimately required
- Photographs
- Irrelevant personal information

Keep any legally permissible fairness evaluation attributes isolated from the ranking pipeline.

Do not infer sensitive characteristics from names, photographs, or resume text.

### Prompt injection protection

Treat resumes and job descriptions as untrusted input.

Test malicious document content attempting to:

- Override agent instructions
- Manipulate ranking scores
- Reveal system prompts
- Access other candidates' data
- Bypass human approval
- Trigger unauthorized tools

Implement strict tool permissions and validated structured outputs.

### Data deletion

Implement candidate erasure across:

- Original uploaded files
- Parsed text
- Extracted fields
- Embeddings in every applicable Chroma collection, including obsolete index versions
- PostgreSQL vector reference records and pending indexing tasks
- Retrieval indexes
- Evidence records
- Applicable cached data
- Workflow data containing candidate PII

Retain only appropriately minimized audit information where justified.

Demonstrate that deleted candidates cannot appear in subsequent retrieval results.

## 21. Evaluation framework

Evaluation is a major project requirement, not an optional feature.

Create an offline, reproducible evaluation pipeline.

### Evaluation dataset

Create:

- At least 50 resumes for the parsing golden set
- A documented collection of realistic job descriptions
- Synthetic or appropriately authorized resume data
- Pooled relevance judgments
- Parsing annotations
- Failure cases
- Prompt injection test cases

For relevance judgments, pool the top results from every retrieval variant.

Provide an annotation interface or export format for two independent human reviewers.

Use a documented relevance scale, for example:

- 0: Not relevant
- 1: Marginally relevant
- 2: Relevant
- 3: Highly relevant

Measure inter-annotator agreement and provide a disagreement resolution process.

Do not fabricate independent human judgments.

Synthetic judgments may be used for development smoke tests but must be clearly distinguished from final evaluation evidence.

### Four mandatory ablations

Evaluate:

1. BM25 only
2. Dense retrieval only
3. Hybrid retrieval using RRF
4. Hybrid retrieval plus reranking

Use identical query sets and relevance judgments for fair comparisons.

### Information retrieval metrics

Implement:

- Recall@50
- nDCG@10
- Mean Reciprocal Rank
- Additional metrics where useful

Calculate percentage improvement over the BM25 baseline:

`Improvement (%) = ((New Score - Baseline Score) / Baseline Score) × 100`

The target is at least 10% relative improvement in nDCG@10 over BM25, supported by statistical significance.

Implement:

- Bootstrap confidence intervals
- Paired significance testing
- Per-query metric reporting
- Failure analysis
- Reproducible random seeds

If the target is not achieved, investigate, improve, and report the actual result.

Do not manipulate datasets or invent evaluation numbers to satisfy the rubric.

Keep tuning and final evaluation data separate where feasible.

### Parsing evaluation

Measure extraction quality on the 50-resume golden set.

Report:

- Field extraction precision
- Recall
- F1 score
- Skill normalization accuracy
- Evidence span accuracy
- OCR performance
- Parsing failure rate

### Fairness and safety evaluation

Implement:

- Relevant slice metrics
- Counterfactual tests
- Prompt injection test suite
- Approval bypass tests
- Candidate deletion tests

Document unexplained disparities and limitations.

### Performance and cost evaluation

Measure:

- Parsing latency
- Embedding latency
- Retrieval latency
- Reranking latency
- End-to-end workflow latency
- p50 and p95 latency
- Model token usage
- Cost per run
- Cost per 1,000 rankings

Define and justify a performance and cost budget before final evaluation.

Clearly define what constitutes one ranking.

Report whether the budget was achieved using the actual demo corpus.

## 22. Offline demo mode

Provide a seeded dataset and a reproducible offline demo.

The complete application must work offline after initial installation and asset downloads, without any cloud API dependency.

Implement:

- Local model configuration using Ollama and Transformers.js; use a lightweight quantized model suitable for CPU execution
- Local PostgreSQL database
- Local standalone Chroma server with persistent filesystem storage and preinstalled native executable or CLI
- Seeded users
- Seeded jobs
- Seeded resumes
- Reproducible indexes
- Local embedding inference
- Local reranking or rubric evaluation fallback

Provide scripts to prepare and cache all model files, OCR language data, browser test binaries and dependencies before disconnecting from the internet. Verify a full end-to-end run with external network access disabled.

Clearly distinguish live model inference, deterministic fallbacks, cached results, and test fixtures.

Do not present cached or mocked results as live agent execution.

## 23. Testing requirements

Implement comprehensive automated tests.

### Unit tests

Test:

- BM25 mathematics
- RRF mathematics
- Score calculation
- Weight validation
- Skill normalization
- Evidence validation
- Evaluation metrics
- Agent state transitions

### Integration tests

Test:

- Authentication
- Database operations
- Resume upload
- PDF and DOCX ingestion
- OCR fallback
- Hybrid retrieval
- Chroma upsert, search, metadata isolation, restart persistence, deletion and index rebuilding
- Cross-store retry and reconciliation after partial failure
- Reranking
- LangGraph execution
- Checkpoint recovery
- Model registry
- Human approval
- Candidate deletion

### End-to-end tests

Use Playwright to verify the complete recruiter journey:

1. Log in.
2. Create a job.
3. Upload resumes.
4. Complete ingestion.
5. Run the agent workflow.
6. View the ranked shortlist.
7. Inspect candidate evidence.
8. Compare candidates.
9. Submit a human decision.
10. Verify the audit event.

### Failure and security tests

Test:

- Invalid files
- Corrupted resumes
- Missing model configuration
- Model timeout
- Database failure
- Chroma unavailable, dimension mismatch, stale vector IDs and cross-store partial failure
- Duplicate requests
- Unauthorized access
- Prompt injection
- Approval bypass
- Workflow iteration limits
- Checkpoint recovery
- Deleted candidate retrieval

Run tests after each implementation phase.

Record actual pass and fail counts.

Do not claim that tests passed if they were not executed.

## 24. Development phases

Complete development incrementally in the following order.

### Phase 1 — Analysis and architecture

- Read specification and skill files.
- Generate requirements matrix.
- Define architecture.
- Design database.
- Document technology choices.

### Phase 2 — Backend foundation

- Initialize Express.js.
- Configure PostgreSQL.
- Create migrations.
- Implement authentication.
- Implement API error handling.

### Phase 3 — Document ingestion

- Implement PDF and DOCX parsing.
- Implement OCR.
- Implement provenance.
- Implement skill normalization.
- Prepare golden-set evaluation.

### Phase 4 — Information retrieval

- Implement BM25.
- Implement embeddings.
- Configure persistent ChromaDB, JavaScript client, vector-store adapter and collection versioning.
- Implement RRF.
- Implement index versioning.

### Phase 5 — Ranking

- Implement reranking.
- Implement decomposed scoring.
- Implement criterion evidence.
- Implement must-have checks.

### Phase 6 — Agentic architecture

- Implement specialized agents.
- Implement tool registry.
- Implement LangGraph StateGraph.
- Implement checkpoints and conditional routing.
- Implement execution traces and bounded retries.

### Phase 7 — Security and human approval

- Implement compliance controls.
- Implement approval workflow.
- Implement audit logging.
- Implement privacy and erasure.

### Phase 8 — Frontend

- Build all recruiter screens.
- Connect real APIs.
- Implement workflow monitoring.
- Implement explanation drawers.
- Implement accessible UI states.

### Phase 9 — Evaluation

- Prepare datasets.
- Implement annotation workflow.
- Run four ablations.
- Calculate metrics.
- Perform significance testing.
- Evaluate safety, fairness, latency, and cost.

### Phase 10 — Final delivery

- Execute full test suite.
- Fix verified defects.
- Complete documentation.
- Prepare seeded offline demo.
- Verify clean installation.
- Prepare report and presentation materials.
- Create a release candidate.

Continue automatically through all phases unless blocked by a genuine external dependency or missing human input.

## 25. Marking rubric compliance

Track every marking criterion explicitly.

| Criterion | Marks | Required evidence |
|---|---:|---|
| Definition and requirements | 5 | 20 FRs, 10 NFRs, test traceability |
| Architecture and agents | 10 | Four or more agents, real state machine, tools, checkpoints, traces |
| Ingestion and data quality | 15 | PDF, DOCX, scans, provenance, normalization, 50-resume evaluation |
| Retrieval and ranking | 20 | BM25, dense, RRF, reranking, subscores, four ablations, measured improvement |
| Models and API | 15 | Registry, model cards, OpenAPI 3.1, auth, async contract, local fallback |
| Security and responsible AI | 10 | Threat model, PII controls, injection tests, erasure, fairness, approvals |
| Recruiter experience | 5 | Working screens, explanation drawer, accessibility, real UI states |
| Evaluation and evidence | 10 | Qrels, agreement, metrics, confidence intervals, significance, failure analysis |
| Deliverables and demo | 5 | Clean clone, tagged release, seeded data, eight-minute narrated demo |
| Report, viva and contribution | 5 | Evidence-backed report, individual contributions, technical trade-offs |
| **Total** | **100** | |

Create `docs/RUBRIC_COMPLIANCE.md` mapping each criterion to implementation files, test results, evaluation outputs, and remaining quality gates.

Do not assign full marks to unverified criteria.

## 26. Final documentation and deliverables

Produce:

- Complete working source code
- Database schema and migrations
- Environment configuration example
- Native installation and startup instructions for PostgreSQL, Chroma and Ollama, with documented filesystem persistence and recovery
- Installation instructions
- Seed scripts
- Offline demo instructions
- Architecture diagrams
- ER diagram
- LangGraph workflow diagram
- Agent responsibility documentation
- Tool registry documentation
- OpenAPI 3.1 specification
- Model registry and model cards
- Requirements traceability matrix
- Threat model
- Privacy and retention documentation
- Automated test results
- Evaluation datasets and scripts
- Ablation results
- Statistical analysis
- Failure analysis
- Final project report
- Viva preparation questions
- Eight-minute narrated demo script and storyboard
- Contribution tracking template
- Tagged release when authorized

Prepare the actual demo recording if supported by the environment; otherwise identify it as a remaining human deliverable.

Do not invent team contributions or claim that a video has been recorded when it has not.

Provide setup commands that are verified to work.

Suggested command interface:

```
npm install
# Start the native PostgreSQL service and local Chroma server in separate terminals first
# Start Ollama locally if required by the configured model
npm run services:check
npm run db:migrate
npm run db:seed
npm run vector:init
npm run vector:rebuild
npm run dev
npm test
npm run test:e2e
npm run evaluate
```

Implement the corresponding scripts instead of merely documenting nonexistent commands. Ensure vector initialization and rebuilding are idempotent, and verify that restarting Chroma preserves indexed data.

## 27. Non-negotiable implementation rules

- Do not use Docker, Docker Compose, containers, or require WSL for local execution.
- Do not use React or other frontend frameworks.
- Use HTML, CSS, and Vanilla JavaScript.
- Use Express.js as the primary backend.
- Use ChromaDB as the primary vector store; do not install or require pgvector.
- Keep PostgreSQL for relational data and workflow checkpoints only.
- Never expose the Chroma service directly to the browser or public internet.
- Use LangGraph.js for real agent orchestration.
- Prefer JavaScript throughout the project.
- Do not introduce Python without a justified technical requirement.
- Do not replace BM25, vector retrieval, or RRF with LLM prompts.
- Do not implement fake agents.
- Do not generate fabricated resume evidence.
- Do not hardcode candidate rankings.
- Do not fabricate evaluation metrics.
- Do not fabricate model costs or latency.
- Do not bypass human approval.
- Do not expose candidate PII unnecessarily.
- Do not leave core features as placeholders.
- Do not stop after creating the frontend.
- Do not stop after generating architecture documentation.
- Do not claim success without executing verification.
- Do not ignore existing skill files.
- Do not silently skip project specification requirements.

## 28. Definition of done

The project is complete only when a recruiter can:

1. Log into the application.
2. Create a job description.
3. Upload multiple PDF, DOCX, and scanned resumes.
4. Extract and inspect structured resume information.
5. Execute the LangGraph.js workflow.
6. Retrieve candidates through BM25 and dense retrieval.
7. Combine results using RRF.
8. Rerank shortlisted candidates.
9. Inspect decomposed scores.
10. Verify claims against original resume evidence.
11. Inspect agent traces and model identifiers.
12. Compare candidates.
13. Make an authenticated human-approved decision.
14. Inspect audit records.
15. Delete candidate data.
16. Run reproducible offline evaluations.
17. Inspect actual performance, fairness, and safety results.
18. Demonstrate the complete system from a clean installation.

All mandatory quality gates must be verified or explicitly documented as unmet.

## 29. Start implementation now

Begin by inspecting the repository, reading the attached project specification, and discovering existing `SKILL.md` files.

Create the implementation plan and requirements traceability matrix, then immediately begin Phase 1 and continue through the remaining phases.

Work autonomously on implementation, debugging, testing, and documentation.

When blocked by an unavailable model, missing credential, independent human annotation, or another external dependency, document the blocker and continue with unrelated implementation tasks.

At the end, provide:

- Implemented features
- Architecture summary
- Test results
- Evaluation results
- Rubric compliance status
- Known limitations
- Remaining human deliverables
- Exact application startup commands

The goal is a complete, working, measurable, explainable, secure, and defensible Advanced Agentic Applicant Tracking System, not simply an AI-powered resume screening demo.

Start building now.