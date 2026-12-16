"""HTTP layer. Thin by design, so these check transport concerns and the
response shapes the frontend's hand-maintained types in lib/api.ts rely on."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from app.database import get_db
from app.main import app
from app.models import Location, Metric
from tests.fixture_data import populate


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


def test_ping_needs_no_database(client):
    assert client.get("/ping").json() == {"status": "ok"}


def test_health_reports_database(client):
    body = client.get("/").json()
    assert body["service"] == "civiclens-api"
    assert body["status"] in ("ok", "degraded")


def test_locations_filter_by_exact_fips(client):
    found = client.get("/locations", params=[("fips", "3401732250"), ("fips", "3401703580")]).json()
    assert sorted(loc["name"] for loc in found) == ["Bayonne", "Hoboken"]


def test_locations_fips_filter_is_capped(client):
    too_many = [("fips", str(n)) for n in range(7)]
    assert client.get("/locations", params=too_many).status_code == 422


def test_list_and_search_locations(client):
    everything = client.get("/locations").json()
    assert len(everything) == 15
    assert [loc["name"] for loc in everything] == sorted(loc["name"] for loc in everything)

    found = client.get("/locations", params={"q": "hob"}).json()
    assert [loc["name"] for loc in found] == ["Hoboken"]
    assert set(found[0]) == {
        "id",
        "fips",
        "name",
        "state",
        "county",
        "location_type",
        "latitude",
        "longitude",
    }


def test_report_shape(client):
    report = client.get("/locations/3401732250/report").json()
    assert report["location"]["name"] == "Hoboken"
    assert "growth_score" not in report
    assert "metric_coverage" not in report
    assert set(report["categories"]) == {"population", "housing", "employment", "transportation"}
    rent = next(s for s in report["categories"]["housing"] if s["metric_key"] == "median_rent")
    assert rent["latest_value"] == 2689
    assert rent["latest_period"] == 2023
    assert len(rent["history"]) == 5
    assert report["headline_changes"]


def test_report_unknown_fips_is_404(client):
    assert client.get("/locations/0000000000/report").status_code == 404


def test_compare(client):
    body = client.get("/compare", params={"fips": ["3401732250", "3401703580"]}).json()
    assert [row["location"]["name"] for row in body["rows"]] == ["Hoboken", "Bayonne"]
    # Employment is countywide, so two Hudson County towns share it.
    assert body["rows"][0]["metrics"]["employment"] == body["rows"][1]["metrics"]["employment"]


def test_compare_aligns_vintages_in_two_queries(client_for, empty_db):
    populate(empty_db)
    codes = ["3401732250", "3401703580"]
    towns = {town.fips: town for town in empty_db.query(Location).filter(Location.fips.in_(codes))}
    for code, year, value in [(codes[0], 2024, 3000), (codes[0], 2018, 2000), (codes[1], 2018, 1000)]:
        empty_db.add(
            Metric(
                location_id=towns[code].id,
                period=year,
                value=value,
                metric_key="median_rent",
                category="housing",
                label="Median Rent",
                unit="$",
                source=f"ACS {year}",
                source_url=f"https://api.census.gov/data/{year}/acs/acs5",
                provenance="measured",
            )
        )
    empty_db.commit()
    queries = []

    def record(*args):
        queries.append(args[2])

    event.listen(empty_db.bind, "before_cursor_execute", record)
    try:
        response = client_for(empty_db).get("/compare", params={"fips": codes})
    finally:
        event.remove(empty_db.bind, "before_cursor_execute", record)
    assert response.status_code == 200
    rows = response.json()["rows"]
    rent = rows[0]["metric_details"]["median_rent"]
    assert (rent["period"], rent["baseline_period"], rent["baseline_value"]) == (2023, 2018, 2000)
    assert rent["value"] == 2689
    assert rows[0]["metrics"]["median_rent"] == 3000
    assert len(queries) == 2


@pytest.mark.parametrize(
    "codes, status",
    [
        (["3401732250"], 400),
        (["3401732250"] * 7, 400),
        (["3401732250", "0000000000"], 404),
    ],
)
def test_compare_rejects_bad_requests(client, codes, status):
    assert client.get("/compare", params={"fips": codes}).status_code == status


def test_ask(client):
    body = client.post("/ask", json={"question": "What is the median rent in Hoboken?"}).json()
    assert body["intent"] == "lookup"
    assert "$2,689" in body["answer"]
    assert body["numeric_check"] == "not_applicable"


def test_ask_without_an_index_still_serves_sql(client_for, empty_db, monkeypatch):
    from tests.fixture_data import populate

    def unavailable():
        raise RuntimeError("provider unavailable")

    monkeypatch.setattr("app.rag.retrieval.get_embedder", unavailable)
    monkeypatch.setattr("app.rag.answer.get_llm", unavailable)
    populate(empty_db)
    response = client_for(empty_db).post("/ask", json={"question": "What is the median rent in Hoboken?"})
    assert response.status_code == 200
    result = response.json()
    assert "$2,689" in result["answer"]
    assert result["retrieval"]["used"] is False


def test_methodology_without_an_index_abstains(client_for, empty_db):
    response = client_for(empty_db).post("/ask", json={"question": "How are percent changes calculated?"})
    assert response.status_code == 200
    assert response.json()["grounded"] is False
    assert "Nothing relevant found" in response.json()["answer"]


def test_corpus_stats(client):
    stats = client.get("/ask/corpus").json()
    assert stats["by_kind"]["methodology"] == 6
    assert stats["by_kind"]["fact_card"] == 15 * 4
    assert stats["embedding_provider"] == ["HashingEmbedder"]
