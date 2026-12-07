#!/usr/bin/env bash
# Build a new, validated CivicLens data release from official sources.
#
# Wraps `python -m ingestion.release_data build`, which writes a NEW SQLite
# file (it never touches DATABASE_URL), fetches Census ACS, BLS LAUS and NJ
# DCA data, rejects demo values and inconsistent county series, and indexes
# the result for Ask. A failed build deletes the partial file.
#
# Requires CENSUS_API_KEY and BLS_API_KEY in the environment or backend/.env.
# Publishing the release is a separate, deliberate step; see
# docs/data-release.md.
#
# Works on macOS, Linux and Git Bash on Windows. The PowerShell equivalent
# is scripts/refresh_data.ps1.
#
# Usage, from the repository root:
#   ./scripts/refresh_data.sh [output-file]
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
python="$root/backend/.venv/bin/python"
[ -x "$python" ] || python="$root/backend/.venv/Scripts/python.exe"
if [ ! -x "$python" ]; then
  echo "No virtualenv at backend/.venv. Create it first (see README, Run locally)." >&2
  exit 1
fi

output="${1:-civiclens-release-$(date +%Y%m%d).db}"
cd "$root/backend"
"$python" -m ingestion.release_data build --output "$output"

echo
echo "Release written to backend/$output."
echo "Try it locally with DATABASE_URL=sqlite:///./$output, then follow"
echo "docs/data-release.md to copy it to a new PostgreSQL database."
