from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_

from ..database import get_db
from .. import models, schemas, series, statewide
from ..observations import load_series

router = APIRouter(prefix="/locations", tags=["locations"])


@router.get("", response_model=list[schemas.LocationOut])
def list_locations(
    q: str | None = Query(None, description="Search by name, state, or FIPS"),
    fips: list[str] | None = Query(
        None,
        max_length=6,
        description="Exact FIPS codes, repeatable. Restoring a shared comparison link needs only "
        "the towns it names, not all 564.",
    ),
    db: Session = Depends(get_db),
):
    query = db.query(models.Location)
    if fips:
        query = query.filter(models.Location.fips.in_(fips))
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                models.Location.name.ilike(like),
                models.Location.state.ilike(like),
                models.Location.fips.ilike(like),
            )
        )
    return query.order_by(models.Location.name).all()


@router.get("/{fips}/report", response_model=schemas.AreaReport)
def get_area_report(fips: str, db: Session = Depends(get_db)):
    location = db.query(models.Location).filter(models.Location.fips == fips).first()
    if not location:
        raise HTTPException(status_code=404, detail=f"No location found for fips '{fips}'")

    series_by_key = load_series(db, [location.id]).get(location.id, {})
    if not series_by_key:
        raise HTTPException(status_code=404, detail="No metric data ingested for this location yet")

    changes = series.headline_changes(series_by_key)

    categories: dict[str, list[dict]] = defaultdict(list)
    for metric in series_by_key.values():
        categories[metric["category"]].append(metric)
    for cat in categories:
        categories[cat].sort(key=lambda s: s["label"])

    return {
        "location": location,
        "categories": categories,
        "headline_changes": changes,
        "context": statewide.town_context(
            db,
            location,
            {key: [p["period"] for p in metric["history"]] for key, metric in series_by_key.items()},
        ),
    }
