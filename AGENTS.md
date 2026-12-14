# CivicLens

CivicLens profiles and compares New Jersey municipalities using published Census ACS, BLS LAUS, and NJ Department of Community Affairs data. Start by checking the branch and working tree, then confirm behavior from the current source, tests, and CI.

## Ownership and GitHub

- Dhruv owns product goals, acceptance criteria, data methods, architecture, infrastructure and spending, production data, and merge and release decisions. Explain tradeoffs when a decision is needed.
- Follow the [engineering workflow](docs/engineering-workflow.md). Use focused issues, commits, and pull requests for tracked changes. Verify the authorized Git and GitHub identity before committing or publishing.
- For substantial changes, use bounded tasks and independent engineering, QA, and product or security review as relevant. Tell reviewers what was actually checked and record human decisions and agent assistance accurately. A draft PR is a request for review.
- Preserve existing work in the checkout and keep substantive changes in an isolated branch. Verify the diff and pinned checks before publishing. Obtain owner review before merging or deploying substantive changes or changing production data.

## Data and application behavior

- Identify municipalities by FIPS and retain county context for duplicate names. Preserve reporting periods, geographic scope, missing data, per-observation provenance, and source links.
- Releases are built in staging. Check the database target before a seed, refresh, copy, or repair. Follow the [data release runbook](docs/data-release.md) for public artifacts and Ask indexing.
- Use SQL for numeric Ask answers. Preserve the numeric check, source citations, retrieval status, and extractive fallback for explanatory answers.
- Compare uses a published snapshot from the validated release. If matching or baseline logic changes, update and verify both the FastAPI and Vercel paths against the same cases.

## Verification

Run backend Ruff and pytest with the pinned development dependencies on Python 3.12. Run frontend npm CI, lint, production build, and Playwright with Node 20. Follow the commands and browser setup in the [engineering workflow](docs/engineering-workflow.md) and current [CI workflow](.github/workflows/ci.yml).
