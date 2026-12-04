"""Validate and build an isolated, measured CivicLens database for release."""

import argparse
from collections import defaultdict
import os
from pathlib import Path
from random import Random
import subprocess
import sys

from sqlalchemy.orm import Session

from app.models import Location, Metric
from ingestion.seed_data import MUNICIPALITIES, build_metric_rows

LABOR_KEYS = {"employment", "unemployment_rate"}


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

    invalid["county labor vintages with inconsistent town values"] = sum(
        len(values) > 1 for values in labor_values.values()
    )
    for loc in locations:
        for period in {acs_start, acs_end}:
            if (loc.id, "population", period) not in measured:
                invalid["missing required ACS population observations"] += 1
        for key in LABOR_KEYS:
            if (loc.id, key, bls_end) not in measured:
                invalid["missing latest county labor observations"] += 1

    errors.extend(f"{count} {reason}." for reason, count in sorted(invalid.items()) if count)
    return errors


def build_database(path: Path, acs_start: int, acs_end: int, bls_end: int) -> None:
    """Build a new SQLite file. Each step receives the same explicit target."""
    path = path.resolve()
    with path.open("xb"):
        pass
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{path.as_posix()}", "EMBEDDING_PROVIDER": "hashing"}
    jobs = [
        ("seed_locations", "--year", str(acs_end)),
        ("fetch_census", "--start-year", str(acs_start), "--end-year", str(acs_end)),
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "check"))
    parser.add_argument("--output", type=Path, help="New staging SQLite file for build")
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

    from app.database import SessionLocal

    with SessionLocal() as db:
        errors = release_errors(db, args.acs_start, args.acs_end, args.bls_end)
    if errors:
        raise SystemExit("Release validation failed:\n" + "\n".join(errors))
    print("Release validation passed.")


if __name__ == "__main__":
    main()
