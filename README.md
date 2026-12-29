# CivicLens

[![CI](https://github.com/dpat0103/CivicLens/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/dpat0103/CivicLens/actions/workflows/ci.yml)
[![Live site](https://img.shields.io/badge/live-civic--lens--khaki.vercel.app-0b6e4f)](https://civic-lens-khaki.vercel.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

CivicLens helps residents see how their New Jersey town is changing and compare it with nearby towns. Explore rent, household income, property taxes, housing construction, and commuting across 564 municipalities.

[Open CivicLens](https://civic-lens-khaki.vercel.app) · [Compare Montclair and Bloomfield](https://civic-lens-khaki.vercel.app/compare?fips=3401347500&fips=3401306260) · [CI](https://github.com/dpat0103/CivicLens/actions/workflows/ci.yml)

![Six frames of CivicLens: the home page, Montclair's town report, statewide rankings with the town map, and a Montclair and Bloomfield comparison](docs/images/demo.gif)

*Recorded from a local build reading the published data.*

## What residents can see

- **Town reports** that rank every figure against all New Jersey towns, with the county and state medians, a rent-versus-income summary and a trend line per indicator.
- **Rankings** of all 564 towns on any indicator, filterable by county and downloadable as CSV, with a shaded map for town-level indicators. Countywide labour figures rank the 21 counties; construction ranks per 1,000 residents.
- **Comparisons** of up to six towns on matched reporting periods, with a shared baseline when every town has one.
- **Ask**, for source-backed lookups, comparisons and methodology questions. Questions outside the data get a refusal.

Design decisions and the competitive review behind them are in [docs/design.md](docs/design.md). See the [engineering workflow](docs/engineering-workflow.md) for issues, pull requests, reviews, screenshots, and release verification.

## How CivicLens works

```mermaid
flowchart LR
  A[Census ACS and BLS LAUS] --> I[Python ingestion]
  B[NJ property tax and construction releases] --> I
  I --> V[Release validation]
  V --> D[(SQLite locally / PostgreSQL in production)]
  V --> P[Versioned town and comparison data]
  P --> N[Next.js on Vercel]
  D --> F[FastAPI]
  F --> N
```

Census county-subdivision FIPS codes identify municipalities. Countywide BLS labor observations retain their geographic scope. Census five-year estimates are compared across nonoverlapping periods for headline changes, and missing observations stay missing. Tax and construction counts use calendar years. Construction rates use the same-vintage population estimate when one is available.

### Rebuilding trust in the data

An old seeded dataset mixed generated municipal employment with measured county totals in the same time series. The release pipeline now rebuilds from official sources, detects known demo fingerprints even when mislabeled as measured, and checks countywide labor values before publishing. The verified staging run contained **63,899 measured observations across 564 municipalities**. The transfer to an empty PostgreSQL target is transactional. See the [data release runbook](docs/data-release.md).

`GET /metrics` lists indicators with the period their statewide ranking uses, `GET /metrics/{key}/rankings` returns every town in that period, and each town report carries a rank, percentile and state distribution per indicator. A newer release becomes the ranking period only once half the towns have reported it.

The town picker filters the published catalog in the browser. Vercel serves shared and interactive comparisons from versioned files exported with the validated release, so those paths work while Render and Neon are idle. The public FastAPI Compare endpoint also remains available for direct callers and reads locations and metric histories in two database queries.

### How Ask keeps numbers honest

The data is numeric, and a language model handed a table of figures will write a fluent, wrong one. Ask is therefore built so a model never supplies a value:

```mermaid
flowchart LR
  Q[Question] --> R[Resolve town names to FIPS]
  R --> C{Rule-based intent router}
  C -- lookup / compare --> S[SQL query] --> T[Formatted answer, no model]
  C -- why / methodology --> H[Hybrid retrieval: dense + BM25] --> G[Generator] --> K{Every number in the retrieved text?}
  K -- yes --> A[Generated answer]
  K -- no --> E[Extractive answer from the same text]
  C -- outside the data --> X[Refusal with suggestions]
```

- **Values come from SQL.** Lookups and comparisons are answered by a database query and a format string, with no model involved.
- **Only "why" questions reach a model**, and only with retrieved records and methodology notes in the prompt.
- **Numbers are checked in code, not by prompt.** A generated answer containing a figure the retrieved text does not contain is discarded for an extractive answer built from that text.
- **Routing is a correctness boundary**, so it is rule-based and covered by parametrised tests rather than delegated to a second model call.
- **Every answer is traceable.** Responses carry the retrieved chunk ids, the resolved FIPS codes, the generator used and the numeric-check result. A labelled eval set measures retrieval quality.

The design notes are in [backend/app/rag/\_\_init\_\_.py](backend/app/rag/__init__.py).

## Run locally

Use Python 3.12 and Node 24. From `backend/`, create and activate `.venv`, then install the development dependencies.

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

## Contributing

Bug reports and ideas are welcome through the issue templates. Pull requests use a template with a test plan, and notable changes are recorded in [CHANGELOG.md](CHANGELOG.md).

CivicLens is an independent project, released under the [MIT License](LICENSE).
