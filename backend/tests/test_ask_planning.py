"""Regression coverage for SQL Ask reporting periods and municipality resolution."""

from app import models
from app.rag.answer import answer_question
from app.rag.query_router import Intent, route

from .fixture_data import populate


def test_category_overview_is_not_reduced_to_a_single_commute_metric():
    result = route("What can you tell me about commuting in", 1)
    assert result.intent is Intent.EXPLANATORY
    assert result.categories == ["transportation"]
    assert result.metric_keys == []


def test_ambiguous_cost_comparison_asks_what_cost_to_compare(db):
    result = answer_question(db, "Which is cheaper, Jersey City or Hoboken?")
    assert result["grounded"] is False
    choices = result["clarification"]["choices"]
    assert [choice["label"] for choice in choices] == ["Median rent", "Median home value", "Property taxes"]
    rent = answer_question(db, choices[0]["question"])
    assert rent["grounded"] is True
    assert set(rent["citations"][0]["metric_keys"]) == {"median_rent"}


def test_shared_county_trend_corrects_an_incorrect_comparison_premise(db):
    result = answer_question(db, "Why did unemployment rise more in Hoboken than Bayonne?")
    assert result["grounded"] is True
    assert "share Hudson County’s unemployment rate. It fell by 0.4 percentage points" in result["answer"]


def test_since_resolves_both_periods_and_discloses_overlap(db):
    answer = answer_question(db, "How has rent changed in Montclair since 2019?")
    assert answer["intent"] == "lookup"
    assert "in 2019 and" in answer["answer"]
    assert "in 2023" in answer["answer"]
    assert "ACS estimates overlap" in answer["answer"]
    assert answer["citations"][0]["periods"] == [2019, 2023]


def test_two_period_lookup_uses_only_requested_observations(db):
    answer = answer_question(db, "What was the unemployment rate in Hoboken in 2019 and 2023?")
    assert answer["intent"] == "lookup"
    assert answer["citations"][0]["periods"] == [2019, 2023]
    assert "percentage points" in answer["answer"]


def test_point_lookup_does_not_imply_a_trend(db):
    answer = answer_question(db, "What is the median rent in Montclair?")
    assert answer["answer"] == "Median Rent in Montclair was $2,041 in 2023."
    assert answer["citations"][0]["periods"] == [2023]
    assert answer["findings"][0]["citation_ids"] == ["sql:3401347500:median_rent"]


def test_missing_requested_baseline_is_not_substituted(db):
    answer = answer_question(db, "How has rent changed in Montclair since 2017?")
    assert not answer["grounded"]
    assert "lacks the observations" in answer["answer"]


def test_duplicate_name_clarification_preserves_question(db):
    answer = answer_question(db, "What is the population of Washington Township in 2020?")
    assert not answer["grounded"]
    options = answer["clarification"]["choices"]
    assert [choice["label"] for choice in options] == [
        "Washington Township (Morris County)",
        "Washington Township (Warren County)",
    ]
    resolved = answer_question(db, options[1]["question"])
    assert resolved["resolved_places"][0]["fips"] == "3404177240"
    assert resolved["citations"][0]["periods"] == [2020]


def test_clarifies_a_bare_duplicate_alongside_a_qualified_one(db):
    answer = answer_question(
        db, "Compare rent in Washington Township (Morris County) and Washington Township"
    )
    assert not answer["grounded"]
    assert answer["clarification"]["choices"][1]["question"].endswith("Washington Township (Warren County)")


def test_resolves_natural_county_qualification(db):
    answer = answer_question(db, "What is the population of Washington Township in Warren County?")
    assert answer["resolved_places"][0]["fips"] == "3404177240"


def test_housing_comparison_uses_housing_indicators(db):
    answer = answer_question(db, "Compare housing in Montclair and Bloomfield")
    assert answer["intent"] == "compare"
    keys = answer["citations"][0]["metric_keys"]
    assert "median_rent" in keys
    assert "median_home_value" in keys
    assert "population" not in keys


def test_directional_comparison_states_result_and_gap(db):
    answer = answer_question(db, "Which has cheaper rent, Montclair or Bloomfield?")
    assert answer["answer"].startswith("Bloomfield had lower median rent than Montclair by $329 in 2023.")
    assert answer["findings"][0]["citation_ids"] == ["sql:3401347500:compare", "sql:3401306260:compare"]
    assert [citation["periods"] for citation in answer["citations"]] == [[2023], [2023]]


def test_two_period_comparison_uses_shared_endpoints(db):
    answer = answer_question(db, "Compare rent in Montclair and Bloomfield in 2019 and 2023")
    assert answer["intent"] == "compare"
    assert [citation["periods"] for citation in answer["citations"]] == [[2019, 2023], [2019, 2023]]


def test_directional_comparison_uses_latest_shared_period(empty_db):
    populate(empty_db)
    bloomfield = empty_db.query(models.Location).filter_by(name="Bloomfield").one()
    empty_db.query(models.Metric).filter_by(
        location_id=bloomfield.id, period=2023, metric_key="median_rent"
    ).delete()
    empty_db.commit()

    answer = answer_question(empty_db, "Which has lower rent, Montclair or Bloomfield?")
    assert answer["grounded"]
    assert [citation["periods"] for citation in answer["citations"]] == [[2022], [2022]]
    assert "in 2022." in answer["findings"][0]["text"]
