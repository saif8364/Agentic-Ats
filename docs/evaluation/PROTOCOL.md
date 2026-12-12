# Evaluation protocol and budgets

Set before full ablation execution, 2026-12-12. All bundled resumes and relevance labels are synthetic development fixtures. They do not satisfy independent human annotation or final grading evidence.

One ranking is one job/candidate scoring operation after shortlist retrieval. For the local 50-document demo, provisional engineering budgets are: p95 non-OCR parse <=5 seconds/document, scanned parse <=30 seconds/page, retrieval <=5 seconds/query after model warmup, reranking <=10 seconds/candidate, complete 50-candidate run <=10 minutes. Report cold model loading separately. Local model API billing is zero; electricity, hardware and maintenance costs are unmeasured, not zero.

Use identical queries/qrels for BM25, dense, RRF and RRF plus the production scorer. Relevant means grade >=2; nDCG uses gain 2^grade-1. Deduplicate candidate IDs before metrics. Unjudged IDs receive zero; pool top 50 from every variant to reduce incompleteness.

Bootstrap 2,000 resamples with seed 42. Two-sided paired sign permutation uses 10,000 resamples with seed 42. Relative uplift is undefined when baseline is zero. Final target requires >=10% relative nDCG@10 uplift and p<0.05 with adjudicated independent human qrels; synthetic data never marks target achieved.

Independent reviewers must separately label exported query/candidate pairs 0–3. Preserve reviewer IDs, original ratings and timestamps, compute Cohen's kappa before adjudication, then have a third reviewer or documented consensus resolve disagreements. Do not fill in human ratings with generated labels. Reserve independent jobs/documents for final evaluation; the template held-out split is not independent real-world validation.
