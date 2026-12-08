"""Validate and build an isolated, measured CivicLens database for release."""

import argparse
from collections import defaultdict
import os
from pathlib import Path
from random import Random
import subprocess
import sys

from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Location, Metric
from app.rag.store import RagChunk
from ingestion.fetch_census import ACS_KEYS
from ingestion.seed_data import MUNICIPALITIES, build_metric_rows

LABOR_KEYS = {"employment", "unemployment_rate"}
CONSTRUCTION_KEYS = ("housing_units_authorized", "housing_units_certified")
# Construction is lumpy in small towns, so one large project followed by a
# reported zero is common and is not an error. A drop of this size is still
# worth a look, since a town that stopped filing can read as a real collapse.
CONSTRUCTION_DROP_REVIEW = 100
# Census suppresses some estimates for very small towns (median rent covers
# about 96% of towns in each vintage). A vintage below this share is a
# failed or partial load, not suppression.
MIN_ACS_COVERAGE = 0.9


def release_errors(db: Session, acs_start: int, acs_end: int, bls_end: int) -> list[str]:
    """Run release checks without changing the database."""
    locations = db.query(Location).all()
    errors = []
    if len(locations) != 564 or any(
        loc.state != "NJ" or not loc.county or len(loc.fips) != 10 or not loc.fips.startswith("34")
        for loc in locations
    ):
        errors.append("Expected 564 NJ county subdivisions with FIPS codes and counties.")

    rng = Random(42)
    demo_values = {
        (town["name"].casefold(), row["metric_key"], row["period"], row["value"])
        for town in MUNICIPALITIES
        for row in build_metric_rows(town, rng)
        if row["period"] > 2023 or row["metric_key"] in {"property_crime_rate", "violent_crime_rate"}
    }
    measured = set()
    acs_counts = defaultdict(int)
    labor_values = defaultdict(set)
    invalid = defaultdict(int)

    for row, location in db.query(Metric, Location).join(Location).all():
        key = row.metric_key
        sample = (location.name.casefold(), key, row.period, row.value)
        if row.provenance != "measured":
            invalid["observations without measured provenance"] += 1
        if sample in demo_values:
            invalid["observations matching known legacy demo data"] += 1
        if not row.source or not row.source_url or not row.source_url.startswith("https://"):
            invalid["observations missing a source"] += 1
        if key in LABOR_KEYS:
            if (
                "countywide" not in row.label.casefold()
                or not row.source_url
                or "/lau/" not in row.source_url
            ):
                invalid["labor observations without countywide LAUS scope"] += 1
            labor_values[(location.county, key, row.period)].add(row.value)
        measured.add((location.id, key, row.period))
        if key in ACS_KEYS:
            acs_counts[key, row.period] += 1

    invalid["county labor vintages with inconsistent town values"] = sum(
        len(values) > 1 for values in labor_values.values()
    )
    vintages = range(acs_start, acs_end + 1)
    for loc in locations:
        for period in vintages:
            if (loc.id, "population", period) not in measured:
                invalid["missing required ACS population observations"] += 1
        for key in LABOR_KEYS:
            if (loc.id, key, bls_end) not in measured:
                invalid["missing latest county labor observations"] += 1

    errors.extend(f"{count} {reason}." for reason, count in sorted(invalid.items()) if count)
    minimum = MIN_ACS_COVERAGE * len(locations)
    for key in sorted(ACS_KEYS - {"population"}):
        thin = [period for period in vintages if acs_counts[key, period] < minimum]
        if thin:
            years = ", ".join(f"{p} ({acs_counts[key, p]} towns)" for p in thin)
            errors.append(f"ACS {key} is missing or incomplete for {years}.")
    return errors


def release_warnings(db: Session) -> list[str]:
    """Observations to review by hand. They do not fail the release."""
    rows = (
        db.query(Location.name, Location.county, Metric.metric_key, Metric.period, Metric.value)
        .join(Location)
        .filter(Metric.metric_key.in_(CONSTRUCTION_KEYS))
        .all()
    )
    series = defaultdict(dict)
    for name, county, key, period, value in rows:
        series[(name, county, key)][period] = value
    warnings = []
    for (name, county, key), values in sorted(series.items()):
        for period, value in sorted(values.items()):
            prior = values.get(period - 1)
            if value == 0 and prior is not None and prior >= CONSTRUCTION_DROP_REVIEW:
                warnings.append(f"{name} ({county}) {key} {period} is 0 after {prior:,.0f} in {period - 1}.")
    return warnings


def print_warnings(db: Session) -> None:
    warnings = release_warnings(db)
    if warnings:
        print(f"Review {len(warnings)} construction counts that drop to 0 against the DCA workbook:")
        print("\n".join(f"  {warning}" for warning in warnings))


def build_database(path: Path, acs_start: int, acs_end: int, bls_end: int) -> None:
    """Build a new SQLite file. Each step receives the same explicit target."""
    path = path.resolve()
    with path.open("xb"):
        pass
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{path.as_posix()}", "EMBEDDING_PROVIDER": "hashing"}
    jobs = [
        ("seed_locations", "--year", str(acs_end)),
        ("fetch_census", "--start-year", str(acs_start), "--end-year", str(acs_end), "--strict"),
        ("fetch_bls_batch", "--start-year", str(acs_start), "--end-year", str(bls_end)),
        ("fetch_nj_housing",),
        (
            "release_data",
            "check",
            "--acs-start",
            str(acs_start),
            "--acs-end",
            str(acs_end),
            "--bls-end",
            str(bls_end),
        ),
        ("build_index",),
    ]
    try:
        for module, *args in jobs:
            subprocess.run([sys.executable, "-m", f"ingestion.{module}", *args], env=env, check=True)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    print(f"Verified staged database and rebuilt the Ask index at {path}")


def copy_release(source, target) -> dict[str, int]:
    """Copy an already validated release into empty tables in one transaction."""
    tables = (Location.__table__, Metric.__table__, RagChunk.__table__)
    counts = {}
    with source.connect() as reader, target.begin() as writer:
        Base.metadata.create_all(writer)
        if writer.dialect.name == "postgresql":
            writer.execute(text("LOCK TABLE locations, metrics, rag_chunks IN ACCESS EXCLUSIVE MODE"))
        if any(writer.execute(select(table.c.id).limit(1)).first() is not None for table in tables):
            raise ValueError("The target already contains CivicLens data. Use an empty staging database.")
        for table in tables:
            count = 0
            last_id = 0
            rows = reader.execute(select(table).order_by(table.c.id)).mappings()
            for batch in rows.partitions(1000):
                writer.execute(table.insert(), [dict(row) for row in batch])
                count += len(batch)
                last_id = batch[-1]["id"]
            counts[table.name] = count
            if writer.dialect.name == "postgresql" and last_id:
                writer.execute(
                    text("SELECT setval(pg_get_serial_sequence(:name, 'id'), :last_id, true)"),
                    {"name": table.name, "last_id": last_id},
                )
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "check", "copy-to-postgres"))
    parser.add_argument("--output", type=Path, help="New staging SQLite file for build")
    parser.add_argument("--input", type=Path, help="Verified SQLite release to copy to PostgreSQL")
    parser.add_argument("--acs-start", type=int, default=2019)
    parser.add_argument("--acs-end", type=int, default=2024)
    parser.add_argument("--bls-end", type=int, default=2024)
    args = parser.parse_args()
    if args.acs_start > min(args.acs_end, args.bls_end):
        parser.error("The start vintage must be at or before both end years.")
    if args.action == "build":
        if args.output is None:
            parser.error("--output is required for build.")
        from dotenv import load_dotenv

        load_dotenv()
        missing = {key for key in ("CENSUS_API_KEY", "BLS_API_KEY") if not os.getenv(key)}
        if missing:
            parser.error(f"Set {', '.join(sorted(missing))} before building from official sources.")
        build_database(args.output, args.acs_start, args.acs_end, args.bls_end)
        return
    if args.action == "copy-to-postgres":
        if args.input is None or not args.input.is_file():
            parser.error("--input must name an existing staging SQLite file.")
        target_url = os.getenv("CIVICLENS_STAGING_DATABASE_URL")
        if not target_url or make_url(target_url).get_backend_name() != "postgresql":
            parser.error("Set CIVICLENS_STAGING_DATABASE_URL to an empty PostgreSQL database.")
        source = create_engine(URL.create("sqlite", database=str(args.input.resolve())))
        target = create_engine(target_url)
        try:
            with Session(source) as db:
                errors = release_errors(db, args.acs_start, args.acs_end, args.bls_end)
                if db.query(RagChunk.id).limit(1).scalar() is None:
                    errors.append("The staged release has no retrieval index.")
                print_warnings(db)
            if errors:
                raise SystemExit("Release validation failed:\n" + "\n".join(errors))
            print("Copied verified release:", copy_release(source, target))
        finally:
            source.dispose()
            target.dispose()
        return

    from app.database import SessionLocal

    with SessionLocal() as db:
        errors = release_errors(db, args.acs_start, args.acs_end, args.bls_end)
        print_warnings(db)
    if errors:
        raise SystemExit("Release validation failed:\n" + "\n".join(errors))
    print("Release validation passed.")


if __name__ == "__main__":
    main()
