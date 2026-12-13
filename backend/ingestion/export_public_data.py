"""Export the town catalog and comparison histories from a validated SQLite release."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import URL
from sqlalchemy.orm import Session

from app.models import Location
from app.observations import comparison_baseline_years, comparison_value, load_series
from app.routers.compare import COMPARE_METRIC_KEYS
from app.schemas import LocationOut
from ingestion.release_data import release_errors


def encode(data: dict) -> bytes:
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def build_assets(db: Session) -> tuple[dict, dict]:
    locations = db.scalars(select(Location).order_by(Location.name, Location.fips)).all()
    series_by_location = load_series(db, [location.id for location in locations])
    source_indices: dict[tuple[str | None, str | None], int] = {}
    towns = {}
    for location in locations:
        series_by_key = series_by_location[location.id]
        population = series_by_key.get("population")
        town = {}
        for key in COMPARE_METRIC_KEYS:
            series = series_by_key.get(key)
            if not series:
                continue
            points = []
            for observation in series["history"]:
                point = comparison_value(series, (observation["period"], None), population)
                source = (point["source"], point["source_url"])
                source_index = source_indices.setdefault(source, len(source_indices))
                points.append(
                    (
                        point["period"],
                        point["value"],
                        point["capped"],
                        source_index,
                        point["per_thousand_residents"],
                    )
                )
            town[key] = {"provenance": series["provenance"], "points": points}
        towns[location.fips] = town

    catalog = {"locations": [LocationOut.model_validate(location).model_dump() for location in locations]}
    comparisons = {
        "metrics": [
            {"key": key, "baselineYears": comparison_baseline_years(key)} for key in COMPARE_METRIC_KEYS
        ],
        "sources": list(source_indices),
        "towns": towns,
    }
    release = sha256(encode({"catalog": catalog, "comparisons": comparisons})).hexdigest()
    return {"release": release, **catalog}, {"release": release, **comparisons}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="Validated, measured SQLite release")
    parser.add_argument("--output-dir", required=True, type=Path, help="Frontend data directory")
    parser.add_argument("--acs-start", type=int, default=2019)
    parser.add_argument("--acs-end", type=int, default=2024)
    parser.add_argument("--bls-end", type=int, default=2024)
    args = parser.parse_args()

    source = args.input.resolve()
    output_dir = args.output_dir.resolve()
    if not source.is_file():
        parser.error("--input must name an existing SQLite release.")
    if args.acs_start > min(args.acs_end, args.bls_end):
        parser.error("The start vintage must be at or before both end years.")

    names = ("town-catalog.json", "comparison-release.json")
    for name in names:
        destination = output_dir / name
        if destination.is_file() and source.samefile(destination):
            parser.error("The output directory would overwrite the input release.")

    url = URL.create("sqlite", database=source.as_uri(), query={"mode": "ro", "uri": "true"})
    engine = create_engine(url)
    try:
        with Session(engine) as db:
            # Hold one SQLite snapshot across validation and export.
            db.execute(text("BEGIN"))
            errors = release_errors(db, args.acs_start, args.acs_end, args.bls_end)
            if errors:
                raise SystemExit("Release validation failed:\n" + "\n".join(errors))
            catalog, comparisons = build_assets(db)
    finally:
        engine.dispose()

    output_dir.mkdir(parents=True, exist_ok=True)
    # Finish both JSON files before replacing either checked-in asset.
    with TemporaryDirectory(dir=output_dir) as staging:
        for name, asset in zip(names, (catalog, comparisons), strict=True):
            (Path(staging) / name).write_bytes(encode(asset) + b"\n")
        for name in names:
            (Path(staging) / name).replace(output_dir / name)
    print(f"Exported {len(catalog['locations'])} towns for web release {catalog['release']}.")


if __name__ == "__main__":
    main()
