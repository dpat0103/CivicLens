"""Run a browser-test API backed by an isolated fixture database."""

import os

import uvicorn

os.environ["ALLOWED_ORIGINS"] = "http://localhost:3198"

from tests.conftest import _make_session  # noqa: E402
from tests.fixture_data import populate  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Location, Metric  # noqa: E402


def main():
    with _make_session() as db:
        populate(db)
        for town in db.query(Location).filter(Location.name.in_(["Montclair", "Bloomfield"])):
            for key, label, value, unit in (
                ("median_rent", "Median Rent", 2200, "$"),
                ("median_household_income", "Median Household Income", 145000, "$"),
                ("renters_cost_burdened_pct", "Renters Spending 30% or More on Rent", 36, "%"),
            ):
                db.add(
                    Metric(
                        location_id=town.id,
                        period=2024,
                        value=value,
                        unit=unit,
                        metric_key=key,
                        label=label,
                        category="housing",
                        provenance="measured",
                        source="Census fixture",
                        source_url="https://www.census.gov/",
                    )
                )
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        uvicorn.run(app, host="127.0.0.1", port=8000)


if __name__ == "__main__":
    main()
