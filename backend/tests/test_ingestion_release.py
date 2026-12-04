from types import SimpleNamespace

import pytest

from app.models import Location, Metric
from ingestion.fetch_census import _computed_renter_count, _ratio, upsert
from ingestion.fetch_nj_housing import municipal_values
from ingestion.release_data import copy_release, release_errors


def test_rent_burden_excludes_households_without_a_computed_share():
    assert _ratio([7, 5, 4, 4], _computed_renter_count("50", "10")) == 50
    assert _computed_renter_count("30", "30") is None
    assert _computed_renter_count("30", "-666666666") is None


def test_nj_reader_keeps_reported_zero_and_omits_blank():
    rows = [
        ["", "", ""],
        ["COMU CODE", "MUNICIPALITY", "total"],
        ["0101", "Absecon", 0],
        ["0102", "Atlantic City", ""],
        [103.0, "Brigantine", 43],
    ]
    sheet = SimpleNamespace(
        name="data", nrows=len(rows), row_values=rows.__getitem__, cell_value=lambda i, j: rows[i][j]
    )
    assert municipal_values(sheet, "comu code", "total") == {"0101": 0, "0103": 43}


def test_release_audit_catches_known_demo_value_mislabeled_measured(empty_db):
    town = Location(name="Princeton", fips="3402160900", state="NJ", county="Mercer")
    empty_db.add(town)
    empty_db.flush()
    empty_db.add(
        Metric(
            location_id=town.id,
            metric_key="median_rent",
            category="housing",
            label="Median Rent",
            value=2435.26,
            period=2025,
            provenance="measured",
            source="Census",
            source_url="https://www.census.gov/",
        )
    )
    empty_db.commit()
    assert "1 observations matching known legacy demo data." in release_errors(empty_db, 2019, 2024, 2024)


def test_observation_upsert_does_not_match_an_unknown_fips_by_name(empty_db):
    town = Location(name="Washington Township", fips="3402777180", state="NJ", county="Morris")
    empty_db.add(town)
    empty_db.commit()
    result = upsert(
        empty_db,
        [
            {
                "fips": "3404177240",
                "match_name": "washington township",
                "period": 2024,
                "metric_key": "population",
            }
        ],
    )
    assert result["matched"] == 0
    assert town.fips == "3402777180"


def test_copy_release_preserves_ids_and_refuses_existing_data(db, empty_db):
    counts = copy_release(db.bind, empty_db.bind)
    assert counts["locations"] == 15
    assert counts["rag_chunks"] == 66
    town = empty_db.query(Location).filter_by(name="Hoboken").one()
    assert empty_db.query(Metric).filter_by(location_id=town.id, metric_key="median_rent").count() == 5
    with pytest.raises(ValueError, match="already contains"):
        copy_release(db.bind, empty_db.bind)
    assert empty_db.query(Location).count() == 15
