# Build a CivicLens data release

From the `backend/` directory, install `requirements-ingestion.txt` into the
Python 3.12 environment. Set `CENSUS_API_KEY` and `BLS_API_KEY` in the ignored
`.env` file or the process environment. Build the release into a new file:

```sh
python -m ingestion.release_data build --output civiclens-staging.db
```

The build loads 2019–2024 ACS and countywide BLS series, annual residential
property tax bills through 2025, and housing units authorized and certified
through 2024. Blank or missing rows stay missing. The 2023 certificate
workbook is excluded because its reporting-year labels conflict.

The release check rejects demo observations and inconsistent county labor
series. It checks the required first and latest population vintages and
latest labor coverage. A failed build removes the new staging file. A passing
build indexes the same observations for Ask.

## Validate before switching the API

Point a local or staging API at the generated database. Check Princeton's
historical rent lookup, Elizabeth's countywide employment series, and the
Montclair–Bloomfield comparison. The inspection should cover matched vintages
and three source links, including an ACS indicator and one state workbook.

To copy the validated release to a new PostgreSQL database, put its URL in
`CIVICLENS_STAGING_DATABASE_URL` and run:

```sh
python -m ingestion.release_data copy-to-postgres --input civiclens-staging.db
```

The command validates the source again and copies locations, metrics, and
retrieval chunks in one database transaction. It stops if the target already
contains CivicLens data. After the PostgreSQL staging API passes the same
checks, point Render's `DATABASE_URL` at the new database and check the public
site. Keep the prior connection available for rollback.
