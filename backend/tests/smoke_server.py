"""Run a browser-test API backed by an isolated fixture database."""

import asyncio
import os

import uvicorn

os.environ["ALLOWED_ORIGINS"] = "http://localhost:3197"

from tests.conftest import _make_session  # noqa: E402
from tests.fixture_data import populate  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Location, Metric  # noqa: E402
from app.rag.corpus import build_corpus  # noqa: E402
from app.rag.embeddings import HashingEmbedder  # noqa: E402
from app.rag.store import index_corpus  # noqa: E402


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
        # Construction counts are ranked per resident, which the map has to label.
        for name, units in (("Montclair", 80), ("Bloomfield", 200)):
            town = db.query(Location).filter(Location.name == name).one()
            db.add(
                Metric(
                    location_id=town.id,
                    period=2023,
                    value=units,
                    unit="count",
                    metric_key="housing_units_authorized",
                    label="Housing Units Authorized",
                    category="housing",
                    provenance="measured",
                    source="DCA fixture",
                    source_url="https://www.nj.gov/dca/",
                )
            )
        # Two towns at the Census income cap, published as 250001 for "$250,000 or more".
        for town in db.query(Location).filter(Location.fips.in_(["3402160900", "3402777180"])):
            db.query(Metric).filter(
                Metric.location_id == town.id,
                Metric.metric_key == "median_household_income",
                Metric.period == 2023,
            ).update({"value": 250001})
        db.commit()
        index_corpus(db, build_corpus(db), HashingEmbedder())
        app.dependency_overrides[get_db] = lambda: db

        # Every request shares this one session and its single SQLite
        # connection, which is not safe across threads. Server-rendered pages
        # fetch in parallel, and overlapping requests failed with "bad
        # parameter or other API misuse" or read mixed-up rows. Handling one
        # request at a time keeps the fixture database consistent. The real
        # API opens a session per request and does not need this.
        one_at_a_time = asyncio.Lock()

        @app.middleware("http")
        async def serialize(request, call_next):
            async with one_at_a_time:
                return await call_next(request)

        uvicorn.run(app, host="127.0.0.1", port=8008)


if __name__ == "__main__":
    main()
