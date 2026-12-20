"""Launch the dashboard, worker and an optional private Chroma process."""

import os
import shutil
import subprocess
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")


def ready(url):
    try:
        return httpx.get(url, timeout=2, trust_env=False).is_success
    except httpx.HTTPError:
        return False


def main():
    import uvicorn

    from app import PORT, app

    if ready(f"http://127.0.0.1:{PORT}/api/health"):
        print(f"Already running at http://127.0.0.1:{PORT}")
        return
    heartbeat = "http://127.0.0.1:8000/api/v2/heartbeat"
    process = None
    try:
        if not ready(heartbeat):
            executable = "Scripts/chroma.exe" if os.name == "nt" else "bin/chroma"
            candidates = [
                p / executable for p in (ROOT / ".chroma", ROOT.parent / ".venv")
            ]
            cli = next(
                (str(p) for p in candidates if p.exists()), shutil.which("chroma")
            )
            if not cli:
                raise SystemExit(
                    "Install the Chroma CLI using the README instructions."
                )
            process = subprocess.Popen(
                [
                    cli,
                    "run",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    "8000",
                    "--path",
                    str(ROOT / "private/chroma"),
                ],
                env={**os.environ, "ANONYMIZED_TELEMETRY": "False"},
            )
            for i in range(60):
                if ready(heartbeat):
                    break
                if process.poll() is not None:
                    raise SystemExit("Chroma failed to start.")
                time.sleep(1)
            else:
                raise SystemExit("Chroma did not respond on port 8000.")
        print(f"Meridian Python | http://127.0.0.1:{PORT}", flush=True)
        uvicorn.run(app, host="127.0.0.1", port=PORT, access_log=False)
    finally:
        if process and process.poll() is None:
            process.terminate()
            process.wait(timeout=15)


if __name__ == "__main__":
    main()
