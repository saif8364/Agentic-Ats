# Meridian · agentic-ats-py

Local Python 3.12 semester project. The existing JavaScript service and the Python edition have different ports, cookies, account tables, jobs and uploads. This directory is self-contained once dependencies, the database and model files are prepared.

## Run this installation on Windows

Start PostgreSQL. Double-click **Start ATS.cmd** in this directory, or open PowerShell here and run

```powershell
.\.venv\Scripts\python.exe start.py
```

Open [the Python dashboard](http://127.0.0.1:8100). Use the administrator email and password from this directory's private `.env`. Seeding runs once. Editing the seed password later does not reset an existing account. Use `.\.venv\Scripts\python.exe store.py` to provision another local team member. Keep the terminal open. Ctrl+C stops the launcher. The launcher reuses a responding Chroma service on 127.0.0.1 port 8000. Otherwise it starts its own native Chroma process. Leave a shared service running if the other edition uses it.

**Try the workflow.** Choose New job, enter a role and a description, and use Find skills in description. Check the suggested criteria, review scoring weights, confirm your review and save. Upload samples/documents/synthetic-001.pdf and synthetic-002.docx. Try synthetic-046.pdf for OCR. Rank selected files once ready. Inspect scores, compare two applicants, download an original and the Word match report, and inspect Processing details. Propose a decision for a reviewer. Open Audit & privacy to set retention. Clean up shows the impact before permanent deletion.

[Demo with synthesized narration](Meridian-demo.mp4) · [Report and model cards](REPORT.md) · [Requirements](REQUIREMENTS.md) · [API schema](openapi.json) · [Benchmark](benchmark/results.json)

## First install on another computer

Use a local PostgreSQL database and an account able to create a schema in it. The app initializes only schema `ats_py`. Install uv and Python 3.12. In this folder, from a new checkout, run

```powershell
uv venv --python 3.12
uv pip install -r requirements.txt
uv venv --python 3.12 .chroma
uv pip install --python .chroma\Scripts\python.exe chromadb==1.5.5
Copy-Item .env.example .env
```

Fill in DATABASE_URL, SEED_EMAIL and a unique SEED_PASSWORD of at least 12 characters. Never overwrite the configured .env. Run the following once with network access or the matching sibling cache.

```powershell
.\.venv\Scripts\python.exe prepare.py
.\.venv\Scripts\python.exe start.py
```

prepare.py verifies SHA-256 for the two tokenizers and two ONNX files. It first checks weights/, then the sibling JS model cache, then the Xenova repository. RapidOCR bundles OCR resources. The app uses local inference with fixed models. No model switcher, Ollama or paid API key is required. Keep PostgreSQL and Chroma on loopback. The default FastAPI documentation page uses external Swagger assets. The JSON schema is available offline at /openapi.json. The app UI itself has no CDN dependency.

## Verify

Keep Chroma running for tests. Tests create and remove random test workspaces. The benchmark runs offline without PostgreSQL or Chroma.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe evaluate.py
```

Optional browser verification uses Playwright from the parent repository, or install it with `npm.cmd install --no-save playwright@1.66.0` and `npx.cmd playwright install chromium`. With the default Python server running, run `.\.venv\Scripts\python.exe browser_test.py`. To regenerate the narrated screenshot walkthrough, set `$env:CAPTURE='1'` before the browser test. Run voice.ps1 in Windows PowerShell with the Zira voice installed. Install imageio-ffmpeg 0.8.2, then run render_demo.py. The demo assets under private/ use only synthetic data.

## Independent evaluation

For new queries use `private/jobs.json` with the structure in [jobs.example.json](jobs.example.json). Replace the example with permissioned, redacted job descriptions and reviewed criteria. Run

```powershell
.\.venv\Scripts\python.exe evaluate.py --jobs private/jobs.json
```

Two people each copy private/pool.csv to a different file and grade all pairs independently before seeing the rankings. Use 0 for irrelevant, 1 for weak, 2 for relevant and 3 for strong supporting evidence. Record disagreements and their cause. Do not edit pool.csv in place, as the evaluator regenerates it. Run

```powershell
.\.venv\Scripts\python.exe evaluate.py --jobs private/jobs.json --labels private/a.csv private/b.csv
```

The report under private/results.json uses mean grades and reports exact agreement. Filenames alone do not prove independence. Human judges must establish that. The dashboard continues to show the synthetic reference benchmark. The benchmark is intentionally small and does not justify deployment on real people.
