$ErrorActionPreference = 'Stop'
$atsRoot = Split-Path -Parent $PSScriptRoot
foreach ($atsService in @('server','worker','chroma')) {
  $atsPidFile = Join-Path $atsRoot "storage/$atsService.pid"
  if (-not (Test-Path -LiteralPath $atsPidFile)) { continue }
  $atsProcessId = [int](Get-Content -LiteralPath $atsPidFile)
  $atsProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $atsProcessId"
  if (-not $atsProcess) { continue }
  $atsExpected = if ($atsService -eq 'server') { 'backend/src/server.js' } elseif ($atsService -eq 'worker') { 'backend/src/workers/main.js' } else { Join-Path $atsRoot '.venv\Scripts\chroma.exe' }
  if ($atsProcess.CommandLine -notlike "*$atsExpected*") { throw "Refusing to stop unrecognized process $atsProcessId" }
  Stop-Process -Id $atsProcessId
  Write-Output "Stopped project-owned $atsService process"
}
