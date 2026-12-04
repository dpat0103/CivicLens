# CivicLens

CivicLens helps residents see how their New Jersey town is changing and compare it with nearby towns. Explore rent, household income, property taxes, housing construction, and commuting across 564 municipalities.

[Open CivicLens](https://civic-lens-khaki.vercel.app) · [Compare Montclair and Bloomfield](https://civic-lens-khaki.vercel.app/compare?fips=3401347500&fips=3401306260) · [CI](https://github.com/dpat0103/CivicLens/actions/workflows/ci.yml)

![Montclair's town report with rent, household income, renter cost burden, property taxes, and housing development](docs/town-report.jpg)

*Montclair in the verified staging build.*

## What residents can see

- A housing story that puts rent, household income, and renter cost burden together.
- Side-by-side town comparisons with matched reporting periods, a shared baseline when available, and links to the sources.
- Annual residential tax bills and housing units authorized or certified for occupancy. State reporting gaps stay visible.
- An Ask tool for source-backed lookups, town comparisons, and methodology questions. A historical question cites the requested year or says the observation is unavailable.

## How CivicLens works

```mermaid
flowchart LR
  A[Census ACS and BLS LAUS] --> I[Python ingestion]
  B[NJ property tax and construction releases] --> I
  I --> V[Release validation]
  V --> D[(SQLite locally / PostgreSQL in production)]
  D --> F[FastAPI]
  F --> N[Next.js town reports and comparisons]
```

Census county-subdivision FIPS codes identify municipalities. Countywide BLS labor observations retain their geographic scope. Census five-year estimates are compared across nonoverlapping periods for headline changes, and missing observations stay missing. Tax and construction counts use calendar years. Construction rates use the same-vintage population estimate when one is available.

### Rebuilding trust in the data

An old seeded dataset mixed generated municipal employment with measured county totals in the same time series. The release pipeline now rebuilds from official sources, detects known demo fingerprints even when mislabeled as measured, and checks countywide labor values before publishing. The verified staging run contained **63,899 measured observations across 564 municipalities**. The transfer to an empty PostgreSQL target is transactional. See the [data release runbook](docs/data-release.md).

The Compare endpoint now fetches locations and metric histories in **two database queries**. The previous code issued 12 queries for a six-town comparison. A regression test checks the fixed query count and verifies that towns use the same vintage when their latest releases differ.

## Run locally

Use Python 3.12 and Node 20 or later. From `backend/`, create and activate `.venv`, then install the development dependencies.

```sh
python -m pip install -r requirements-dev.txt
```

For offline demo data, run the seed and indexing commands below. Demo observations are labeled in the app. For measured data, follow the [data release runbook](docs/data-release.md) and use the resulting SQLite file as `DATABASE_URL`.

```sh
python -m ingestion.seed_data
python -m ingestion.build_index
```

From `frontend/`, run `npm ci`. Start both servers from the repository root with `./scripts/start.sh` or `.\scripts\start.ps1`. The frontend defaults to port 3000 and the API to port 8000.

## Verification

CI runs Ruff, pytest, frontend lint, a production build, and Playwright browser checks. The browser suite uses a fixture API on port 8008 and the built frontend on port 3197. For a local run, build with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8008`, then run `npx playwright test` from `frontend/`. Set `CIVICLENS_PYTHON` to the Python virtual environment executable if it is not on your path.

CivicLens is an independent project.
