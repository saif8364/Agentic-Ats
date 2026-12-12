#!/usr/bin/env sh
set -eu
ats_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
mkdir -p "$ats_root/storage/chroma"
export ANONYMIZED_TELEMETRY=False
exec "$ats_root/.venv/bin/chroma" run --path "$ats_root/storage/chroma" --host 127.0.0.1 --port 8000
