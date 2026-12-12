# Evidence by marking criterion

Each row points to the implementation and the outstanding checks. See TEST_RESULTS.md for executed checks. No marks are self-awarded.

| Criterion | Marks | Evidence | Remaining work |
|---|---:|---|---|
| Definition | 5 | REQUIREMENTS.md, project.md | Reconcile with missing original PDF |
| Architecture and agents | 10 | backend/src/graph/workflow.js, tools/registry.js, backend/tests/graph.test.js and persistence.test.js | Registry covers four tools. Expand coverage and test worker interruption |
| Ingestion | 15 | backend/src/ingestion/parse.js, evaluation/results/parsing.json | Dates, structured employment, accomplishments, field calibration and diverse scans |
| Retrieval | 20 | backend/src/retrieval, ranking, evaluation/results/latest.json | Calibrate with held-out labels, add filters and meet significance and uplift target |
| Models and API | 15 | docs/model-cards/README.md, docs/api/openapi.json | Pin model revisions, complete response schemas and runtime metrics, verify Ollama |
| Responsible AI | 10 | docs/security/THREAT_MODEL.md, backend/tests/security.test.js, scoring-privacy.test.js, api.test.js | Retention enforcement, broader safety and fairness evaluation, partial failure recovery |
| Recruiter experience | 5 | frontend/js/pages, tests/e2e/workspace.spec.js | Pagination, ranking filters, keyboard and screen-reader audit |
| Evaluation | 10 | evaluation/results, docs/evaluation/PROTOCOL.md | Human labels, agreement, adjudication, held-out evaluation, energy and total run costs |
| Delivery | 5 | README.md, scripts, docs/report/DEMO.md | Clean clone, full network isolation, Linux rehearsal, release and recording |
| Report and viva | 5 | docs/report/REPORT.md | Verify contributions, final presentation and oral defense |
