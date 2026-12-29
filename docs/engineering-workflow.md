# CivicLens engineering workflow

## Issues, branches, and pull requests

1. Track user-visible changes, bugs, and substantive engineering work in a focused GitHub issue. Capture the observed problem, expected behavior, acceptance checks, and decisions the owner needs to make. Link the related issue when the work is already tracked.
2. Check the branch and working tree before editing. Preserve unrelated work and use a short-lived `<type>/<issue-number>-<slug>` branch, as section 4 of the standards in [AGENTS.md](../AGENTS.md) describes. Verify the authorized Git author and authenticated GitHub account before creating commits or publishing.
3. Keep implementation and verification distinct on substantial changes. Assign small areas of ownership and get independent engineering, QA, and security or product review when appropriate. Record what reviewers actually checked. Attribute human decisions and agent assistance accurately.
4. Inspect the full diff and run the relevant pinned checks. Open a draft PR linked to the issue. Include the problem, decisions, verification with actual results, data or deployment steps, known failures, and any remaining limits. Update the draft as the work changes.
5. For visible or interactive changes, include screenshots when they help reviewers check the outcome. Show the relevant page and state, use before and after when the appearance changes, and note the viewport when layout matters. Keep screenshots free of private data. Add browser or network evidence when an image alone cannot establish the behavior.
6. Have the owner review production data updates, infrastructure changes, and release plans. Assistants may merge other finished pull requests for the owner once CI and an independent review pass. The owner decides on releases and on any deployment other than the automatic one that follows a merge. After an authorized release, verify the public user journey and retain the rollback path.

Use `Fixes #N` when merging the PR completes every applicable acceptance check. Use `Part of #N` for staged work. A review by an agent is recorded as agent review.

## Verification

Run the commands in clean environments with the versions pinned by the repository and its [CI workflow](../.github/workflows/ci.yml).

From `backend/` with Python 3.12:

```sh
python -m pip install -r requirements-dev.txt
python -m ruff check .
python -m ruff format --check .
python -m pytest -q
```

The two documented offline retrieval failures are expected. Investigate unexpected failures and unexpected passes.

From `frontend/` with Node 24:

```sh
npm ci
npm run lint
NEXT_PUBLIC_API_URL=http://127.0.0.1:8008 npm run build
npx playwright install chromium
npx playwright test
```

In PowerShell, set `$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:8008'` before the build and use `npm.cmd` and `npx.cmd` when needed. Set `CIVICLENS_PYTHON` to the pinned Python environment executable. Playwright launches the fixture API and the production frontend build.

For public data changes, check FIPS, periods, provenance, source links, and missing or capped values. For changes meant to work during a backend outage, verify a production frontend build while the test API is down. Before starting a release, follow the [data release runbook](data-release.md) and confirm the exact database and artifact targets.
