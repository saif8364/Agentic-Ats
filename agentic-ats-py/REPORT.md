# Project report and viva notes

## Scope

Meridian produces a shortlist for one reviewed role and one explicitly selected set of resumes. It supports recruiter review. It cannot establish future performance, verify employment claims, or decide who should be hired. The supplied three-page brief requires an inspectable model registry. Model selection by end users is outside this implementation.

## Design and trade-offs

The browser is adapted from the existing Meridian vanilla JavaScript UI. A Python FastAPI process serves it and exposes an OpenAPI 3.1 schema at /openapi.json. All data APIs except login require a session cookie. Mutations require a loopback Origin on the configured port and, after login, the X-CSRF-Token header containing the session's csrfToken. POST /api/v1/resumes/upload takes multipart resumes and returns 202 with file IDs. Poll GET /api/v1/resumes/{id}. POST /api/v1/jobs/{id}/runs accepts the reviewed version and ready resume_ids, returns 202, and exposes stage and status via GET /api/v1/runs/{id}. Results and traces use the /rankings and /traces suffixes. A failed run can be retried via POST /retry on its resource.

PostgreSQL keeps the private originals, derived fields, normalized vectors, decisions, session records and checkpoint state in schema ats_py. Its transactions and advisory locks serialize conflicting writes. This is easy to recover on one machine, but storing large byte arrays and scanning JSON objects has a cost. A single worker processes queued jobs serially. A second worker waits on a database lock. No GPU or external inference service is needed.

| LangGraph state | Tool | Output |
|---|---|---|
| Planner | plan | Bound list of tools and selected IDs |
| Extractor | criteria | Draft skills and explicit year suggestions. Human-reviewed fields govern scoring |
| Compliance | privacy-screen | Job guard and flagged document IDs |
| Retriever | bm25+dense+rrf | Three ordered lists on the selected subset |
| Ranker | cross-encoder+rubric | At most 50 scored items |
| Critic | span-verifier | Verifies quoted source and required-skill coverage, attaches model versions |
| Human review | authenticated proposal and review | Pending, approved or declined with actor, reason and timestamp |

Tool dispatch uses a fixed registry. Agent stages are deterministic functions with explicit transitions. The graph has a recursion cap of nine and a trace cap of twelve. The worker persists state, successful nodes, attempt, time and status after each tool. Recovery replays the graph while skipping completed tools. Failed processing is retryable up to three attempts, with automatic backoff for HTTP errors. Deletion rechecks the selection under a workspace lock and workers check record existence before publishing.

## Evidence and ranking

PDF lines carry page coordinates. Pages with fewer than twelve extracted characters use OCR at 150 dpi. DOCX uses paragraphs followed by table cells. Fields point to their source span, character offsets and confidence. Digital confidence 1 indicates direct transcription only. OCR confidence comes from the recognizer. Neither measures claim truth. Year requirements use explicit claims, without estimating overlapping work histories.

Candidate features are allowlisted skill, occupational and year spans in source order. The query includes reviewed criteria, title and description. BM25 uses k1 1.2 and b 0.75. Dense retrieval uses 384-dimensional unit vectors in a temporary Chroma collection per run. Only opaque positions and embeddings enter Chroma. Embedding fingerprints version the vectors and trigger recomputation for a mismatch. RRF sums 1/(60 + rank) across both lists. A quantized cross-encoder evaluates the first fifty pairs. A missing cross-encoder file triggers local embedding similarity. Inspect actual model IDs to detect fallback.

Default weights are required skills 35, experience 25, preferred skills 15, semantic relevance 15, qualifications and certificates 10. Non-applicable categories drop out, and active weights normalize to 100. Skill coverage is matched terms divided by listed terms. Experience is claimed years divided by required years, capped at one. Semantic relevance uses the sigmoid of a relevance logit, not a calibrated hiring probability. Source lines shown for that component illustrate inputs, not causal attribution. Insufficient evidence produces gaps for review. No cutoff initiates a decision.

## Model cards

Maintainer for all entries is the local project operator. Versions in the registry use a fingerprint of tokenizer and model bytes, the installed OCR package version, or a project rule version. Full expected hashes are in weights.json. Local model service charges are zero. Wall-clock latency includes CPU inference but excludes electricity and hardware amortization.

| Component | Source and training | Observed synthetic result | Limit |
|---|---|---|---|
| all-MiniLM-L6-v2 | Xenova ONNX conversion of a sentence-pair encoder | Dense nDCG@10 1.0, p95 30.6 ms per embedding | Dictionary filtering can omit paraphrases |
| ms-marco-MiniLM-L-6-v2 | Xenova ONNX conversion of a passage relevance cross-encoder trained on MS MARCO | Final nDCG@10 1.0, p95 278 ms per batch up to 8 | Truncates at 256 tokens and is not recruitment-calibrated |
| RapidOCR 1.4.4 | Packaged PaddleOCR detectors and recognizers | Five clean scans, downstream skill F1 1.0, p95 8.39 s per page | Rotations, complex scans and languages untested |
| document-v1 | pdfplumber, python-docx and project layout rules | 50/50 parsed | Tables, unusual columns and text embedded in DOCX images need verification |
| criteria-v1 | Project rules without trained parameters | Template skill F1 1.0 | A skill mention may lack relevant context |
| BM25-RRF | Project implementation of sparse scoring and rank fusion | Both nDCG@10 1.0 | Only five job templates |

The OCR package declares Apache-2.0. Check the applicable upstream and conversion terms before redistributing model files. The code archive excludes the weights. Project-authored rules and reused frontend code remain under the project's own terms. The registry links to aggregate measurements. Component latency observations differ in units, so a per-batch number cannot be read as a per-document cost.

## Evaluation and failure analysis

The reproducible benchmark runs the same Python readers and scoring functions on 50 synthetic files and five template jobs. It substitutes exact normalized dot products for temporary Chroma search to isolate model behavior. All variants pool the entire 50-document collection. The development labels come from the template role. There are no independent judgments or human agreement scores in these measurements.

| Variant | Recall@50 | nDCG@10 | 95% query bootstrap interval | MRR |
|---|---:|---:|---|---:|
| BM25 | 1 | 1 | [1, 1] | 1 |
| Dense | 1 | 1 | [1, 1] | 1 |
| RRF hybrid | 1 | 1 | [1, 1] | 1 |
| Rerank | 1 | 1 | [1, 1] | 1 |

The measured change is 0%, paired sign-permutation p = 1. The requested significant 10% relative gain is unmet. Templates repeat distinctive terms, BM25 is already perfect and Recall@50 cannot distinguish variants at this corpus size. Confidence intervals are degenerate because all five queries tie. Five paired observations also have insufficient resolution for a two-sided exact p below .05. Collect more genuine permissioned job queries, harder negatives, paraphrases and a larger candidate pool. Freeze the dataset and collect two independent judgments before tuning. The supplied workflow reports exact agreement and averages the grades.

Ranking p95 was 2.45 s across five in-process runs of fifty resumes after ingestion. Parsing p95 was 6.06 s across fifty files, dominated by scans. The API-fee cost per thousand local rankings was zero. No total energy budget or load-test target was verified. Format slices all scored skill F1 1.0. One counterfactual test checks that changing a gender label leaves model input unchanged. This provides no population-level fairness estimate.

## Threats and privacy

The trust boundary is one local workstation. Scrypt hashes, expiring random session tokens, HTTP-only strict cookies, Origin and CSRF checks, rate limits, workspace-scoped lookups, role checks and parameterized SQL protect supported operations. Uploaded files are untrusted. The service limits file sizes, page counts and expanded DOCX sizes. It rejects recognized sensitive criteria and excludes flagged lines from ranking. It never executes candidate instructions. Workspaces can inspect originals, so access needs oversight. Malformed documents, obfuscated injection, indirect proxies and sparse dictionaries remain risks. Do not expose the local services publicly or use real candidate files without further review. Logs should never contain candidate text. The application disables HTTP access logging and LangSmith tracing.

Deleting a resume removes its original, parsed data, embedding, linked runs, traces and checkpoints. Temporary Chroma collections are removed after retrieval, with a further queued cleanup on deletion. Audit records keep actor, action, entity and time. Approved or declined decisions retain their status and links to opaque identifiers while erasure redacts reasons. Pending proposals are withdrawn. Retention is opt-in and checked hourly. Backups, already downloaded files and physical PostgreSQL storage reclamation are outside the app. Reviewer and recruiter permissions are distinct, but an administrator can both propose and review. Strict separation of people needs an additional policy.

## Viva and contribution record

Be ready to demonstrate a missing skill, a retry, the original evidence, and a deletion. Explain why RRF combines ranks, why cross-encoding has a cap, why the weighted score cannot be interpreted as a probability, and why the benchmark has a ceiling effect. The submitted walkthrough uses real synthetic-workspace screens with a synthesized voice. It does not evidence any person's contribution. No team member names, hours, judgments or sign-offs have been inferred. Each member must record their actual module, change references and trade-off before claiming individual credit.
