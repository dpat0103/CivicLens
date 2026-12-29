# Changelog

Notable changes to CivicLens. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Data releases are rebuilt from
official sources and are noted where a change needs one.

## [Unreleased]

### Added
- A town map on Rankings, shaded in fifths, and a locator map on each town report (#35).
- Town pages, the Towns list and shared comparisons are rendered on the
  server, with page titles, social cards for town reports, a sitemap and
  robots.txt (#46).
- Ask allows 10 questions a minute per visitor and 300 an hour overall, and
  says how long to wait when a limit is reached. Each question writes one
  structured log line, and questions are capped at 300 characters (#48).
- Issue and pull request templates, this changelog and an MIT license (#50).
- Statewide rankings of all 564 towns on any indicator, with county filters
  and CSV download, in a new Rankings tab (#39).
- Town reports rank each figure against every New Jersey town, with county
  and state medians, a rent-versus-income summary and a trend line per
  indicator (#39).
- A design system, an app shell with phone navigation, and a home page that
  explains what CivicLens covers (#37).
- Shared comparison links show progress, and explain a slow start, while the
  API wakes. `GET /locations?fips=` restores a link in one small request (#27).

### Changed
- CI and the Vercel build run on Node 24, since Node 20 is past end of life (#57).
- Ask presents sources beside findings and supports county clarification and editable reporting-year follow-ups (#68).
- Ask can fall back to lexical retrieval when a hosted embedding provider or its index is unavailable (#21).
- Ask links findings to verified records and serves straightforward lookups when the retrieval index is unavailable (#67).
- Ask filters evidence by topic and geography before ranking and flags gaps in causal evidence (#66).
- Ask answers historical trends and matched town comparisons and asks for the county when a municipality name is ambiguous (#65).
- Ask calls Claude through the official Anthropic SDK, with the model and
  effort set by `ANTHROPIC_MODEL` and `ANTHROPIC_EFFORT` (#47).
- Ask caches its retrieval index and place list per database instead of
  rebuilding them for every question (#45).
- A release fails when any ACS vintage is missing or covers too few towns,
  not only the first and last (#44).
- `/ask` uses the generator set by `LLM_PROVIDER`. A missing key or a failed
  model call falls back to the extractive generator instead of failing (#28).
- Data refresh scripts build a new validated release instead of updating the
  live database in place (#29).

### Removed
- The Growth Score, from the API and Ask as well as the UI (#26).
- The in-place migration and repair scripts. Releases are rebuilt from
  official sources instead (#43).
- Dead ingestion code, unused client helpers and the `PGVECTOR_ENABLED`
  setting, which had no effect (#28, #29).

### Fixed
- Towns that filed no construction reports were recorded as 0 new units.
  They are now missing, and a release lists sudden drops to 0 for review
  (#41). Needs a data rebuild.
- Census medians at the top or bottom of the published range, such as
  incomes of $250,000+, show as limits instead of exact figures, and towns
  at the same limit share a rank (#42). Needs a data rebuild for Ask.

## [1.0.0] - 2026-12-04

The portfolio release: verified town data and housing comparisons (#11).

### Added
- A release pipeline that builds a new database from Census ACS, BLS LAUS
  and NJ Department of Community Affairs sources, rejects demo data and
  inconsistent county labor series, and copies a validated release to an
  empty PostgreSQL database in one transaction (#6).
- Renter cost burden, average residential property tax, housing units
  authorized and certificates of occupancy (#6).
- A "What's changing" section on town reports with each trend's actual
  baseline and latest year (#4).

### Changed
- Next.js 16.5.0, with npm audit findings resolved (#9).
- Documentation for the release (#10).

### Removed
- The Growth Score from town reports and Compare (#4).

### Fixed
- Seeded municipal employment had been mixed with measured county totals in
  the same series. The verified release holds 63,899 measured observations
  across 564 municipalities (#6, #11).

## [0.1.0] - 2026-10-15

The first public version: town reports and comparisons on a mix of seeded
data and the Census API, with a FastAPI backend on Render and a Next.js
frontend on Vercel (#1).

[Unreleased]: https://github.com/dpat0103/CivicLens/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/dpat0103/CivicLens/compare/v0.1.0...v1.0.0
[0.1.0]: https://github.com/dpat0103/CivicLens/releases/tag/v0.1.0
