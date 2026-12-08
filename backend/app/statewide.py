"""Place a town's figures among every New Jersey municipality.

Rankings use one reporting period per indicator so no town is ranked against
a newer release. Two indicators need a different unit of comparison:

  employment, unemployment_rate   BLS publishes these by county. Every town in
                                  a county carries the same value, so they are
                                  ranked among the 21 counties.
  housing_units_*                 Raw counts mostly measure town size, so they
                                  are ranked per 1,000 residents.
"""

from collections import defaultdict
from statistics import median, quantiles

from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from . import models
from .census_caps import capped
from .observations import CONSTRUCTION_KEYS, LEGACY_DEMO_KEYS

COUNTYWIDE_KEYS = {"employment", "unemployment_rate"}
# A newer period counts as the statewide period only once this share of the
# best-covered period has reported, so a partial release doesn't shrink a
# ranking to a handful of early reporters.
MIN_COVERAGE = 0.5


def scope(key: str) -> str:
    return "county" if key in COUNTYWIDE_KEYS else "municipality"


def measure(key: str) -> str:
    return "per_1000" if key in CONSTRUCTION_KEYS else "value"


def choose_period(counts: dict[int, int]) -> int | None:
    if not counts:
        return None
    best = max(counts.values())
    return max(period for period, n in counts.items() if n >= best * MIN_COVERAGE)


def position(value: float, values: list[float]) -> dict:
    """Rank 1 is the highest value. Equal values share a rank, so every town
    at a Census cap is tied. Percentile is the share of the others below."""
    n = len(values)
    above = sum(v > value for v in values)
    below = sum(v < value for v in values)
    return {
        "rank": above + 1,
        "ties": n - above - below,
        "count": n,
        "percentile": round(below / (n - 1) * 100) if n > 1 else None,
    }


def summary(values: list[float]) -> dict:
    if not values:
        return {"min": None, "p10": None, "p25": None, "median": None, "p75": None, "p90": None, "max": None}
    if len(values) == 1:
        v = values[0]
        return {"min": v, "p10": v, "p25": v, "median": v, "p75": v, "p90": v, "max": v}
    deciles = quantiles(values, n=10, method="inclusive")
    quartiles = quantiles(values, n=4, method="inclusive")
    return {
        "min": min(values),
        "p10": round(deciles[0], 2),
        "p25": round(quartiles[0], 2),
        "median": round(median(values), 2),
        "p75": round(quartiles[2], 2),
        "p90": round(deciles[-1], 2),
        "max": max(values),
    }


def _population_by_town(db: Session, periods: set[int]) -> dict[int, dict[int, float]]:
    if not periods:
        return {}
    rows = (
        db.query(models.Metric.location_id, models.Metric.period, models.Metric.value)
        .filter(models.Metric.metric_key == "population", models.Metric.period <= max(periods))
        .all()
    )
    out: dict[int, dict[int, float]] = defaultdict(dict)
    for location_id, period, value in rows:
        out[location_id][period] = value
    return out


def _residents(population: dict[int, float], period: int) -> float | None:
    """Same-period population, else the nearest earlier estimate."""
    earlier = [p for p in population if p <= period]
    return population[max(earlier)] if earlier else None


def _observations(db: Session, pairs: list[tuple[str, int]]) -> list:
    return (
        db.query(
            models.Metric.metric_key,
            models.Metric.period,
            models.Metric.value,
            models.Metric.provenance,
            models.Location.id,
            models.Location.fips,
            models.Location.name,
            models.Location.county,
        )
        .join(models.Location)
        .filter(or_(*(and_(models.Metric.metric_key == k, models.Metric.period == p) for k, p in pairs)))
        .all()
    )


def _entries(key: str, rows: list, population: dict[int, dict[int, float]]) -> list[dict]:
    """One comparable entry per town (or per county for countywide figures)."""
    entries = []
    seen_counties = set()
    for row in rows:
        compared = row.value
        if measure(key) == "per_1000":
            residents = _residents(population.get(row.id, {}), row.period)
            if not residents:
                continue
            compared = round(row.value / residents * 1000, 2)
        if scope(key) == "county":
            if row.county in seen_counties:
                continue
            seen_counties.add(row.county)
        entries.append(
            {
                "fips": row.fips,
                "name": row.county if scope(key) == "county" else row.name,
                "county": row.county,
                "value": row.value,
                "compared_value": compared,
                "capped": capped(key, row.value),
                "provenance": row.provenance,
            }
        )
    return entries


def catalog(db: Session) -> list[dict]:
    counts = (
        db.query(
            models.Metric.metric_key,
            models.Metric.period,
            func.count(models.Metric.id),
            func.max(models.Metric.label),
            func.max(models.Metric.unit),
            func.max(models.Metric.category),
        )
        .filter(models.Metric.metric_key.notin_(LEGACY_DEMO_KEYS))
        .group_by(models.Metric.metric_key, models.Metric.period)
        .all()
    )
    by_key: dict[str, dict] = {}
    for key, period, n, label, unit, category in counts:
        entry = by_key.setdefault(key, {"counts": {}, "label": label, "unit": unit, "category": category})
        entry["counts"][period] = n
    out = []
    for key, entry in by_key.items():
        period = choose_period(entry["counts"])
        out.append(
            {
                "metric_key": key,
                "label": entry["label"].replace(" (Countywide)", ""),
                "unit": entry["unit"],
                "category": entry["category"],
                "period": period,
                "periods": sorted(entry["counts"]),
                "scope": scope(key),
                "measure": measure(key),
            }
        )
    return sorted(out, key=lambda m: (m["category"], m["label"]))


def rankings(db: Session, key: str, period: int) -> dict:
    rows = _observations(db, [(key, period)])
    population = _population_by_town(db, {period}) if measure(key) == "per_1000" else {}
    entries = _entries(key, rows, population)
    values = [e["compared_value"] for e in entries]
    for entry in entries:
        entry["rank"] = position(entry["compared_value"], values)["rank"]
    entries.sort(key=lambda e: (e["rank"], e["name"]))
    return {"period": period, "summary": summary(values), "rows": entries}


def town_context(db: Session, location: models.Location, periods: dict[str, list[int]]) -> dict[str, dict]:
    """Statewide and county position of a town's figures.

    `periods` maps metric_key to the periods the town reports. Each figure is
    ranked in the statewide ranking period when the town reports it, so a
    release only a few towns have published yet doesn't produce a ranking of
    two. Otherwise the town's own latest period is used.
    """
    ranking_period = {m["metric_key"]: m["period"] for m in catalog(db)}
    pairs = [
        (k, ranking_period[k] if ranking_period.get(k) in own else max(own))
        for k, own in periods.items()
        if k not in LEGACY_DEMO_KEYS and own
    ]
    if not pairs:
        return {}
    rows_by_key = defaultdict(list)
    for row in _observations(db, pairs):
        rows_by_key[row.metric_key].append(row)
    construction_periods = {p for k, p in pairs if measure(k) == "per_1000"}
    population = _population_by_town(db, construction_periods)

    out = {}
    for key, period in pairs:
        entries = _entries(key, rows_by_key[key], population)
        own = next(
            (
                e
                for e in entries
                if (e["county"] == location.county if scope(key) == "county" else e["fips"] == location.fips)
            ),
            None,
        )
        if own is None:
            continue
        values = [e["compared_value"] for e in entries]
        county_values = [e["compared_value"] for e in entries if e["county"] == location.county]
        context = {
            "period": period,
            "scope": scope(key),
            "measure": measure(key),
            "value": own["compared_value"],
            **position(own["compared_value"], values),
            "state": summary(values),
            "county_median": None,
            "county_rank": None,
            "county_count": None,
            "capped": own["capped"],
        }
        if scope(key) == "municipality" and len(county_values) > 1:
            county_position = position(own["compared_value"], county_values)
            context["county_median"] = round(median(county_values), 2)
            context["county_rank"] = county_position["rank"]
            context["county_count"] = county_position["count"]
        out[key] = context
    return out
