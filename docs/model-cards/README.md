# Model cards

Owner for all application integrations: project maintainer (individual name not supplied). Intended use: local recruitment decision support with explicit human review. No model is validated to predict job performance.

## Xenova/all-MiniLM-L6-v2

Task: 384-dimensional mean-pooled normalized sentence embeddings, q8 ONNX CPU runtime through Transformers.js. Provider: local. Upstream license Apache-2.0. Training summary: sentence-transformers model derived from MiniLM for sentence similarity; exact training provenance must be reviewed upstream. Local inference and 384-dimensional output verified; synthetic retrieval results in evaluation/results/latest.json. Source: https://huggingface.co/Xenova/all-MiniLM-L6-v2 and https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2.

Limitations: token truncation, domain shift, small synthetic evaluation; no recruitment-specific calibration. Downloaded files are cached under storage/models. Model revision is currently repository identifier plus cached file contents, not a pinned upstream commit; immutable artifact manifests are an outstanding reproducibility gate. No cloud fallback. Candidate text is redacted before embedding, but redaction is heuristic.

## Xenova/ms-marco-MiniLM-L-6-v2

Task: paired query/passage cross-encoder relevance. q8 ONNX CPU runtime. Upstream MS MARCO cross-encoder; Apache-2.0 upstream model. Source: https://huggingface.co/Xenova/ms-marco-MiniLM-L-6-v2 and https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2. Verified paired tokenizer API and actual local logits. Best passage logit is retained; sigmoid maps it to a bounded semantic feature with default weight 15%. This value is not a calibrated hiring-success probability. All scoring code remains inspectable.

Evaluation: measured on 250 synthetic candidate/query scoring operations. See performance.json and latest.json. Local model API charges zero; compute/energy costs unmeasured. Calibration on independent judgments remains pending. No automatic cloud fallback. Ollama is an explicitly selectable alternative, not silently invoked.

## Tesseract English

Task: OCR for PDF pages with less than 30 extracted text characters. Tesseract.js 7.0.0, English language data from https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz. Runtime and engine license Apache-2.0; language asset provenance requires separate retention. Five synthetic scans parsed successfully. OCR confidence is the engine's confidence, not a calibrated field probability. Limited testing of skew, handwriting, columns or low-quality scans. Cached language data allows offline use.

## Deterministic components

skill-dictionary-v1: exact skill aliases with source offsets; confidence null. literal-match-v1: quoted requirement and explicit experience matches; no guessed employment chronology. job-rule-extractor-v1: explicit fallback, separates preferred/required skill mentions and flags ambiguity; always requires human review. These are algorithms, not learned models, and their limitations must remain visible.

## qwen2.5:1.5b / Ollama

Configured optional local structured-output extraction/reranking path. Installation/inference not verified: native disk-space constraint. No actual latency, quality, license verification or offline success claimed for this provider. Do not present it as available until installed and tested.
