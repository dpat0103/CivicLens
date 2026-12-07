from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import schemas, statewide
from ..database import get_db

router = APIRouter(prefix="/metrics", tags=["metrics"])


@router.get("", response_model=list[schemas.MetricInfo])
def list_metrics(db: Session = Depends(get_db)):
    """Every indicator with the period its statewide ranking uses."""
    return statewide.catalog(db)


@router.get("/{metric_key}/rankings", response_model=schemas.Rankings)
def get_rankings(
    metric_key: str,
    period: int | None = Query(None, description="Defaults to the latest period most towns report."),
    db: Session = Depends(get_db),
):
    metric = next((m for m in statewide.catalog(db) if m["metric_key"] == metric_key), None)
    if metric is None:
        raise HTTPException(status_code=404, detail=f"No indicator named '{metric_key}'")
    if period is not None and period not in metric["periods"]:
        raise HTTPException(status_code=404, detail=f"No {metric['label']} data for {period}")
    result = statewide.rankings(db, metric_key, period or metric["period"])
    return {"metric": metric, **result}
