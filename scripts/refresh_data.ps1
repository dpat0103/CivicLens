# Build a new, validated CivicLens data release from official sources.
#
# Wraps `python -m ingestion.release_data build`, which writes a NEW SQLite
# file (it never touches DATABASE_URL), fetches Census ACS, BLS LAUS and NJ
# DCA data, rejects demo values and inconsistent county series, and indexes
# the result for Ask. A failed build deletes the partial file.
#
# Requires CENSUS_API_KEY and BLS_API_KEY in the environment or backend\.env.
# Publishing the release is a separate, deliberate step; see
# docs\data-release.md.
#
# Windows only. On macOS, Linux or Git Bash use scripts/refresh_data.sh.
#
# Usage, from the repository root:
#   .\scripts\refresh_data.ps1 [-Output civiclens-release.db]

param([string]$Output = "civiclens-release-$(Get-Date -Format yyyyMMdd).db")

$root = Split-Path $PSScriptRoot -Parent
$python = Join-Path $root "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    Write-Host "No virtualenv at backend\.venv. Create it first (see README, Run locally)." -ForegroundColor Red
    exit 1
}

Push-Location (Join-Path $root "backend")
try {
    & $python -m ingestion.release_data build --output $Output
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Release build failed (exit code $LASTEXITCODE). No release file was kept." -ForegroundColor Red
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "Release written to backend\$Output." -ForegroundColor Green
Write-Host "Try it locally with DATABASE_URL=sqlite:///./$Output, then follow"
Write-Host "docs\data-release.md to copy it to a new PostgreSQL database."
