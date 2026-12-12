$ErrorActionPreference = 'Stop'
$atsRoot = Split-Path -Parent $PSScriptRoot
$atsData = Join-Path $atsRoot 'storage/chroma'
New-Item -ItemType Directory -Force -Path $atsData | Out-Null
$env:ANONYMIZED_TELEMETRY = 'False'
& (Join-Path $atsRoot '.venv/Scripts/chroma.exe') run --path $atsData --host 127.0.0.1 --port 8000
