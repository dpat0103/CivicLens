from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas, scoring
from ..observations import comparison_periods, comparison_value, load_series

router = APIRouter(prefix="/compare", tags=["compare"])

# The metrics shown as columns in the comparison table, in display order.
COMPARE_METRIC_KEYS = [
    "median_rent",
    "median_household_income",
    "renters_cost_burdened_pct",
    "average_property_tax",
    "housing_units_authorized",
    "housing_units_certified",
    "population",
    "employment",
    "unemployment_rate",
    "avg_commute_minutes",
]


@router.get("", response_model=schemas.CompareResponse)
def compare_locations(
    fips: list[str] = Query(..., description="Repeatable query param, e.g. ?fips=3403919000&fips=3401736080"),
    db: Session = Depends(get_db),
):
    if len(fips) < 2:
        raise HTTPException(status_code=400, detail="Provide at least 2 fips codes to compare")
    if len(fips) > 6:
        raise HTTPException(status_code=400, detail="Compare supports at most 6 locations at once")

    locations = db.query(models.Location).filter(models.Location.fips.in_(fips)).all()
    by_fips = {location.fips: location for location in locations}
    for code in fips:
        if code not in by_fips:
            raise HTTPException(status_code=404, detail=f"No location found for fips '{code}'")

    town_series = load_series(db, [location.id for location in locations])
    keys = [key for key in COMPARE_METRIC_KEYS if any(key in series for series in town_series.values())]
    periods = {
        key: comparison_periods([town_series[by_fips[code].id].get(key) for code in fips], key)
        for key in keys
    }
    rows = []
    for code in fips:
        location = by_fips[code]
        series_by_key = town_series[location.id]
        score, _, coverage = scoring.compute_growth_score(series_by_key)
        details = {
            key: comparison_value(series_by_key[key], periods[key], series_by_key.get("population"))
            for key in keys
            if key in series_by_key
        }
        rows.append(
            {
                "location": location,
                "growth_score": score,
                "metric_coverage": coverage,
                "metrics": {
                    key: series_by_key[key]["latest_value"] if key in series_by_key else None for key in keys
                },
                "metric_details": details,
            }
        )

    return {"metric_keys": keys, "rows": rows}
