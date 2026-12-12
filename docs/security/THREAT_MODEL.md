# Threat model and privacy limits

Assets: uploaded resumes, extracted text, credentials, ranking evidence, workflow checkpoints, approvals and audit records. Trust boundaries: browser/API, untrusted documents/parser, worker/model, PostgreSQL/Chroma, and human review.

Implemented controls: HTTP-only SameSite cookies, JWT issuer/audience/algorithm restrictions, database session revocation, exact-origin mutation checks, CSRF tokens, rate limits, parameterized SQL, role and workspace checks, Zod request/output validation, file signatures, DOCX entry/expanded-size limits, bounded PDF pages/render area, private random upload paths, local model endpoints, no model-controlled tools, deterministic source-span checks, transactional approvals with reasons and minimized audit events. Do not log document content or credential values.

Prompt-injection detection is heuristic and cannot prove a document safe. Documents never supply executable tool names or commands. Skills, content redaction and evidence extraction are currently deterministic heuristics; protected attributes written indirectly or without labels may escape redaction. This requires a broader adversarial/counterfactual corpus before real recruitment deployment. No sensitive attributes are inferred.

Erasure invalidates workspace runs and removes candidate availability synchronously under the same workspace lock used by workers. Outbox tasks then erase original files, vectors across recorded index versions, vector references, parsed text and all workspace checkpoint threads. Audit actor/action/time identifiers remain. All workspace runs are invalidated conservatively because existing checkpoints may contain the whole candidate corpus. Index rebuilds share the workspace lock and publish only after count validation.

Remaining hardening: parser process isolation and CPU termination; encrypted backups; least-privilege PostgreSQL application credentials instead of the supplied local administrator account; malicious indirect personal attributes; session CSRF token rotation behavior across multiple tabs; comprehensive race/failure-injection tests; retention enforcement; automatic malware scanning. Existing safeguards are not a declaration of production readiness.

No autonomous hiring decisions: proposals require an authenticated recruiter/administrator, and review requires reviewer/administrator role, a reason, candidate/run binding and an audit record. Worker resume validates a persisted human decision. Test decisions concern only synthetic candidates.
