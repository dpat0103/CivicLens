"""Statewide rankings and the context attached to town reports."""

import pytest
from fastapi.testclient import TestClient

from app import statewide
from app.database import get_db
from app.main import app
from app.models import Location, Metric
from tests.fixture_data import TOWNS, populate


@pytest.fixture
def client_for():
    def make(session):
        app.dependency_overrides[get_db] = lambda: session
        return TestClient(app)

    yield make
    app.dependency_overrides.clear()


@pytest.fixture
def client(client_for, db):
    return client_for(db)


def test_position_ranks_highest_first_and_counts_ties_once():
    values = [10, 20, 20, 30]
    assert statewide.position(30, values) == {"rank": 1, "ties": 1, "count": 4, "percentile": 100}
    assert statewide.position(20, values) == {"rank": 2, "ties": 2, "count": 4, "percentile": 33}
    assert statewide.position(10, values) == {"rank": 4, "ties": 1, "count": 4, "percentile": 0}
    assert statewide.position(5, [5])["percentile"] is None


def test_a_partial_newer_release_does_not_become_the_ranking_period():
    assert statewide.choose_period({2022: 560, 2023: 564, 2024: 40}) == 2023
    assert statewide.choose_period({2023: 564, 2024: 400}) == 2024
    assert statewide.choose_period({}) is None


def test_summary_handles_small_samples():
    assert statewide.summary([])["median"] is None
    assert statewide.summary([7])["p10"] == 7
    assert statewide.summary([1, 2, 3, 4, 5])["median"] == 3


def test_catalog_lists_periods_and_comparison_units(client):
    metrics = {m["metric_key"]: m for m in client.get("/metrics").json()}
    assert metrics["median_rent"]["period"] == 2023
    assert metrics["median_rent"]["periods"] == [2019, 2020, 2021, 2022, 2023]
    assert metrics["employment"]["scope"] == "county"
    assert metrics["employment"]["label"] == "Employment"
    assert metrics["median_rent"]["scope"] == "municipality"


def test_rankings_sort_every_town_by_value(client):
    body = client.get("/metrics/median_rent/rankings").json()
    rows = body["rows"]
    assert body["period"] == 2023
    assert len(rows) == len(TOWNS)
    assert [r["name"] for r in rows[:2]] == ["Hoboken", "Princeton"]
    assert rows[0]["rank"] == 1 and rows[0]["value"] == 2689
    assert [r["rank"] for r in rows] == sorted(r["rank"] for r in rows)
    assert body["summary"]["max"] == 2689
    assert body["summary"]["min"] == 1003


def test_countywide_rankings_list_each_county_once(client):
    rows = client.get("/metrics/employment/rankings").json()["rows"]
    counties = {town[2] for town in TOWNS}
    assert sorted(r["name"] for r in rows) == sorted(counties)


@pytest.mark.parametrize(
    "path", ["/metrics/not_a_metric/rankings", "/metrics/median_rent/rankings?period=1990"]
)
def test_rankings_unknown_metric_or_period_is_404(client, path):
    assert client.get(path).status_code == 404


def test_report_places_a_town_in_the_state_and_its_county(client):
    rent = client.get("/locations/3401347500/report").json()["context"]["median_rent"]
    # Montclair's 2,041 is behind Hoboken, Princeton and Washington Township (Morris).
    assert (rent["rank"], rent["count"], rent["period"]) == (4, len(TOWNS), 2023)
    assert rent["percentile"] == round(11 / 14 * 100)
    # Essex fixture towns: Montclair, Bloomfield, Newark.
    assert (rent["county_rank"], rent["county_count"]) == (1, 3)
    assert rent["county_median"] == 1712
    assert rent["state"]["min"] == 1003


def test_report_ranks_countywide_figures_among_counties(client):
    employment = client.get("/locations/3401347500/report").json()["context"]["employment"]
    assert employment["scope"] == "county"
    assert employment["count"] == len({town[2] for town in TOWNS})
    assert employment["county_rank"] is None


def test_construction_is_ranked_per_thousand_residents(client_for, empty_db):
    populate(empty_db)
    towns = {t.fips: t for t in empty_db.query(Location)}
    # Newark builds more units, but far fewer per resident than Montclair.
    for fips, units in [("3401351000", 900), ("3401347500", 400)]:
        empty_db.add(
            Metric(
                location_id=towns[fips].id,
                period=2023,
                value=units,
                metric_key="housing_units_authorized",
                category="housing",
                label="Housing Units Authorized",
                unit="count",
                provenance="measured",
            )
        )
    empty_db.commit()
    client = client_for(empty_db)
    rows = client.get("/metrics/housing_units_authorized/rankings").json()["rows"]
    assert [r["name"] for r in rows] == ["Montclair", "Newark"]
    assert rows[0]["compared_value"] == round(400 / 40128 * 1000, 2)
    context = client.get("/locations/3401347500/report").json()["context"]["housing_units_authorized"]
    assert (context["measure"], context["rank"]) == ("per_1000", 1)


def test_a_town_ahead_of_the_state_is_ranked_in_the_shared_period(client_for, empty_db):
    populate(empty_db)
    montclair = empty_db.query(Location).filter(Location.fips == "3401347500").one()
    empty_db.add(
        Metric(
            location_id=montclair.id,
            period=2024,
            value=2500,
            metric_key="median_rent",
            category="housing",
            label="Median Rent",
            unit="$",
            provenance="measured",
        )
    )
    empty_db.commit()
    rent = client_for(empty_db).get("/locations/3401347500/report").json()["context"]["median_rent"]
    assert (rent["period"], rent["count"], rent["rank"]) == (2023, len(TOWNS), 4)


def test_towns_at_the_census_rent_cap_are_flagged_and_tied(client_for, empty_db):
    populate(empty_db)
    towns = {t.fips: t for t in empty_db.query(Location)}
    for fips in ("3401347500", "3401351000"):
        empty_db.query(Metric).filter(
            Metric.location_id == towns[fips].id, Metric.metric_key == "median_rent", Metric.period == 2023
        ).update({"value": 3501})
    empty_db.commit()
    client = client_for(empty_db)
    rows = client.get("/metrics/median_rent/rankings").json()["rows"]
    assert [(r["name"], r["rank"], r["capped"]) for r in rows[:3]] == [
        ("Montclair", 1, "above"),
        ("Newark", 1, "above"),
        (rows[2]["name"], 3, None),
    ]
    report = client.get("/locations/3401347500/report").json()
    context = report["context"]["median_rent"]
    assert (context["rank"], context["ties"], context["capped"]) == (1, 2, "above")
    rent = next(s for s in report["categories"]["housing"] if s["metric_key"] == "median_rent")
    assert rent["latest_capped"] == "above"
    assert rent["change_5y_pct"] is None and rent["change_1y_pct"] is None
