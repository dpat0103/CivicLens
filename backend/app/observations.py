"""Assemble metric histories for reports and comparisons."""

from collections import defaultdict

from sqlalchemy.orm import Session

from . import models, series as series_lib
from .census_caps import capped

STATE_HOUSING_KEYS = {"average_property_tax", "housing_units_authorized", "housing_units_certified"}
CONSTRUCTION_KEYS = {"housing_units_authorized", "housing_units_certified"}
LEGACY_DEMO_KEYS = {
    "new_housing_permits",
    "property_crime_rate",
    "violent_crime_rate",
    "transit_ridership_index",
}


def load_series(db: Session, location_ids: list[int]) -> dict[int, dict]:
    rows = (
        db.query(models.Metric)
        .filter(models.Metric.location_id.in_(location_ids))
        .order_by(models.Metric.period)
        .all()
    )
    grouped = defaultdict(list)
    for row in rows:
        if row.metric_key not in LEGACY_DEMO_KEYS:
            grouped[row.location_id, row.metric_key].append(row)

    locations = defaultdict(dict)
    for (location_id, key), observations in grouped.items():
        latest = observations[-1]
        series = series_lib.build_series(
            [(row.period, row.value) for row in observations],
            latest.category,
            key,
            latest.label,
            latest.unit,
            latest.source,
        )
        series["source_url"] = latest.source_url
        series["provenance"] = (
            "measured" if all(r.provenance == "measured" for r in observations) else "simulated"
        )
        series["sources_by_period"] = {r.period: (r.source, r.source_url) for r in observations}
        locations[location_id][key] = series
    return locations


def comparison_baseline_years(key: str) -> int:
    # ACS releases pool five years. Other measures are calendar-year values.
    return 3 if key in STATE_HOUSING_KEYS or key in {"employment", "unemployment_rate"} else 5


def comparison_periods(series: list[dict | None], key: str) -> tuple[int, int | None] | None:
    if not series or any(item is None for item in series):
        return None
    shared = set.intersection(*({point["period"] for point in item["history"]} for item in series))
    if not shared:
        return None
    current = max(shared)
    years = comparison_baseline_years(key)
    baseline = max((period for period in shared if period <= current - years), default=None)
    return current, baseline


def comparison_value(series: dict, periods: tuple[int, int | None] | None, population: dict | None) -> dict:
    current, baseline = periods or (series["latest_period"], None)
    history = {row["period"]: row["value"] for row in series["history"]}
    value = history[current]
    source, source_url = series["sources_by_period"][current]
    rate = None
    if series["metric_key"] in CONSTRUCTION_KEYS and population:
        population_value = next((p["value"] for p in population["history"] if p["period"] == current), 0)
        if population_value > 0:
            rate = round(value / population_value * 1000, 1)
    key = series["metric_key"]
    return {
        "value": value,
        "period": current,
        "capped": capped(key, value),
        "baseline_value": history.get(baseline),
        "baseline_period": baseline,
        "baseline_capped": capped(key, history.get(baseline)),
        "source": source,
        "source_url": source_url,
        "per_thousand_residents": rate,
        "provenance": series["provenance"],
    }
