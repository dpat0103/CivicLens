# Build a CivicLens data release

From the `backend/` directory, install `requirements-ingestion.txt` into the
Python 3.12 environment. Set `CENSUS_API_KEY` and `BLS_API_KEY` in the ignored
`.env` file or the process environment. Build the release into a new file:

```sh
python -m ingestion.release_data build --output civiclens-staging.db
```

The build loads 2019–2024 ACS and countywide BLS series, annual residential
property tax bills through 2025, and housing units authorized and certified
through 2024. Blank or missing rows stay missing. The construction
workbooks list a town that filed no reports with a total of 0 and a blank
one-and-two-family column; those rows are read as missing, while a total of 0
with explicit zeros in the breakdown is a reported 0. The 2023 certificate
workbook is excluded because its reporting-year labels conflict.

The release check rejects demo observations and inconsistent county labor
series. It requires population for every town in every ACS vintage, at least
90% town coverage for each other ACS indicator in each vintage, and the latest
labor figures. The build stops if any ACS vintage cannot be fetched. A failed
build removes the new staging file. A passing build indexes the same
observations for Ask.

The check also lists construction counts that fall to 0 after 100 or more
units the year before. These do not fail the release, since one large project
followed by a quiet year is common in small towns. Compare each against the
DCA workbook before publishing.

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


## Publish the Vercel town directory and comparison snapshot

From `backend/`, export both assets from the **same validated SQLite release**
used to stage PostgreSQL:

```sh
python -m ingestion.export_public_data --input civiclens-staging.db --output-dir ../frontend/src/data
```

When the source release uses different ACS or BLS year bounds, pass the same
`--acs-start`, `--acs-end`, and `--bls-end` values used for staging. The
exporter revalidates the SQLite file using a read-only connection. The two
generated files carry the same content ID. Keep them together in one commit and
deploy them with the frontend. They contain public town and comparison fields,
including the sources and projected values needed to align reporting periods.

In a Vercel preview or the production build with the fixture API stopped,
search in the town picker and open a shared comparison using the generated
release. Compare values, reporting periods, caps, missing data and source links
with the staged API. Town reports, rankings and Ask use the live API.

Coordinate the Vercel deployment and Render database switch so the public
views use the same release. Restore the prior Vercel deployment and prior Render
database URL if rolling that release back.

## Rebuild the town map

The map shapes come from the Census cartographic boundary file, not from the data release, so they only need a rebuild when the town list or the boundary vintage changes. Download [cb_2024_34_cousub_500k.zip](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_34_cousub_500k.zip) and, from `backend/`, run:

```sh
python -m ingestion.export_town_map --boundaries cb_2024_34_cousub_500k.zip --catalog ../frontend/src/data/town-catalog.json --output ../frontend/src/data/town-map.json
```

The export stops if any town in the catalog has no boundary.
