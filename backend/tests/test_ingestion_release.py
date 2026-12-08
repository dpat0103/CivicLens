from types import SimpleNamespace

import pytest

from app.models import Location, Metric
from ingestion.fetch_census import _computed_renter_count, _ratio, upsert
from ingestion.fetch_nj_housing import municipal_values
from ingestion.release_data import copy_release, release_errors, release_warnings
from tests.fixture_data import populate


def test_rent_burden_excludes_households_without_a_computed_share():
    assert _ratio([7, 5, 4, 4], _computed_renter_count("50", "10")) == 50
    assert _computed_renter_count("30", "30") is None
    assert _computed_renter_count("30", "-666666666") is None


def _sheet(rows):
    return SimpleNamespace(
        name="data", nrows=len(rows), row_values=rows.__getitem__, cell_value=lambda i, j: rows[i][j]
    )


def test_nj_reader_keeps_reported_zero_and_omits_blank():
    rows = [
        ["", "", ""],
        ["COMU CODE", "MUNICIPALITY", "total"],
        ["0101", "Absecon", 0],
        ["0102", "Atlantic City", ""],
        [103.0, "Brigantine", 43],
    ]
    assert municipal_values(_sheet(rows), "comu code", "total") == {"0101": 0, "0103": 43}


def test_nj_construction_reader_omits_towns_that_did_not_report():
    # Shapes copied from the DCA 2024 permit workbook (house_24.xls).
    rows = [
        ["house, 8/7/2025", "", "", "", "", ""],
        ["COMU CODE", "MUNICIPALITY", "TOTAL", "ONETWO", "MULTI", "MIXED"],
        ["0104", "BUENA BORO", 3.0, 1.0, "", 2.0],
        ["0105", "BUENA VISTA TWP", 0.0, 0.0, "", 0.0],
        ["0713", "MONTCLAIR TOWN", 0.0, "", "", 0.0],
        ["0905", "HOBOKEN CITY", 0.0, 0.0, 0.0, 0.0],
        ["0906", "JERSEY CITY", 0.0, "", "", 0.0],
        ["9999", "STATE OFFICE", 0.0, "", "", 0.0],
    ]
    assert municipal_values(_sheet(rows), "comu code", "total", "onetwo") == {
        "0104": 3.0,
        "0105": 0.0,
        "0905": 0.0,
    }


def test_nj_construction_reader_requires_the_breakdown_column():
    rows = [["COMU CODE", "MUNICIPALITY", "TOTAL"], ["0101", "ABSECON CITY", 0.0]]
    with pytest.raises(ValueError, match="Missing expected headings"):
        municipal_values(_sheet(rows), "comu code", "total", "onetwo")


def test_release_lists_construction_that_drops_to_zero_for_review(empty_db):
    town = Location(name="Hackensack", fips="3400328680", state="NJ", county="Bergen")
    empty_db.add(town)
    empty_db.flush()
    for key, values in {
        "housing_units_authorized": {2021: 3, 2022: 1188, 2023: 0},
        "housing_units_certified": {2021: 120, 2022: 99, 2023: 0},
    }.items():
        empty_db.add_all(
            Metric(
                location_id=town.id, metric_key=key, category="housing", label=key, value=value, period=period
            )
            for period, value in values.items()
        )
    empty_db.commit()
    assert release_warnings(empty_db) == [
        "Hackensack (Bergen) housing_units_authorized 2023 is 0 after 1,188 in 2022."
    ]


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


def test_release_rejects_a_missing_middle_acs_vintage(empty_db):
    populate(empty_db)
    before = release_errors(empty_db, 2019, 2023, 2023)
    assert not [e for e in before if "median_rent" in e or "population" in e]

    empty_db.query(Metric).filter(
        Metric.metric_key.in_(["median_rent", "population"]), Metric.period == 2021
    ).delete()
    empty_db.commit()
    errors = release_errors(empty_db, 2019, 2023, 2023)
    assert "ACS median_rent is missing or incomplete for 2021 (0 towns)." in errors
    assert "15 missing required ACS population observations." in errors


def test_release_tolerates_census_suppression_in_a_few_towns(empty_db):
    populate(empty_db)
    town = empty_db.query(Location).first()
    empty_db.query(Metric).filter(Metric.location_id == town.id, Metric.metric_key == "median_rent").delete()
    empty_db.commit()
    assert not [e for e in release_errors(empty_db, 2019, 2023, 2023) if "median_rent" in e]
