"""Verify numeric formatting and the boundary between evidence and model output."""

import json

import pytest
from requests import ConnectionError

from app.rag.answer import answer_question
from app.rag.llm import ExtractiveLLM
from app.rag.numeric_check import extract_numbers, ungrounded_numbers


class ExplodingLLM:
    name = "exploding"

    def generate(self, system, user):
        raise AssertionError("the model was reached on a numeric question")


class InventingLLM:
    """Writes a plausible sentence around a figure that is not in context."""

    name = "inventing"

    def generate(self, system, user):
        return "Employment is countywide, and Hudson County added 12,345 jobs last year."


class FaithfulLLM:
    """Chooses a registered finding; the server formats the value."""

    name = "faithful"

    def generate(self, system, user):
        assert "$2,041" in json.loads(user)["evidence"]["e1"]
        return '["e1"]'


class TestExtractNumbers:
    @pytest.mark.parametrize(
        "text, expected",
        [
            ("$2,410", {2410.0}),
            ("2410", {2410.0}),
            ("10.9%", {10.9}),
            ("in 2023, a change of +10.9%", {2023.0, 10.9}),
            ("down 4.1% from $1,250.50.", {4.1, 1250.5}),
            ("figures for 2019 through 2023", {2019.0, 2023.0}),
            ("a 5-year estimate", {5.0}),
            ("no numbers here", set()),
        ],
    )
    def test_formats(self, text, expected):
        assert extract_numbers(text) == expected

    def test_formatting_differences_are_grounded(self):
        assert ungrounded_numbers("Rent was 2410 dollars, up 10.9 percent.", "Rent $2,410, +10.9%") == []

    def test_a_rounded_figure_is_not_grounded(self):
        # Close is not the same. A model rounding $2,410 to $2,400 has
        # changed the figure.
        assert ungrounded_numbers("Rent is about $2,400.", "Rent was $2,410.") == [2400.0]


def test_invented_number_triggers_extractive_fallback(db):
    question = "Explain the unemployment numbers in Camden"
    result = answer_question(db, question, llm=InventingLLM())
    expected = answer_question(db, question, llm=ExtractiveLLM())

    assert result["numeric_check"] == "failed_fallback"
    assert "12,345" not in result["answer"]
    assert result["answer"] == expected["answer"]
    assert result["retrieval"]["generator"] == "extractive"


def test_valid_evidence_selection_is_rendered_with_its_exact_observation(db):
    result = answer_question(db, "Tell me about housing in Montclair", llm=FaithfulLLM())
    assert result["numeric_check"] == "passed"
    assert result["retrieval"]["generator"] == "faithful"
    citation = result["citations"][0]
    assert result["answer"] == "Median Rent in Montclair was $2,041 in 2023."
    assert result["findings"] == [{"text": result["answer"], "citation_ids": [citation["chunk_id"]]}]
    assert citation["fips"] == "3401347500"
    assert citation["periods"] == [2023]
    assert citation["metric_keys"] == ["median_rent"]
    assert citation["sources"] and citation["source_urls"]


@pytest.mark.parametrize(
    "output",
    [
        "Median rent in Bloomfield was $2,041 in 2023.",
        "Median rent in Montclair was $2,041 in 2020.",
        "Median rent in Montclair fell by 2,041% in 2023.",
        '["e1", "invented"]',
    ],
)
def test_unverified_factual_output_or_reference_is_discarded(db, output):
    class Model:
        name = "test"

        def generate(self, system, user):
            return output

    answer = answer_question(db, "Tell me about housing in Montclair", llm=Model())
    expected = answer_question(db, "Tell me about housing in Montclair", llm=ExtractiveLLM())
    assert answer["numeric_check"] == "failed_fallback"
    assert answer["findings"] == expected["findings"]


def test_extractive_generator_always_passes(db):
    result = answer_question(db, "Why did the median rent change in Camden?", llm=ExtractiveLLM())
    assert result["numeric_check"] == "passed"


def test_sql_answers_report_no_generated_numbers(db):
    result = answer_question(db, "What is the median rent in Montclair?", llm=ExplodingLLM())
    assert result["numeric_check"] == "not_applicable"


def test_should_i_comparison_is_answered_from_sql(db):
    result = answer_question(
        db, "Should I move to Montclair or Bloomfield for cheaper rent?", llm=ExplodingLLM()
    )
    assert result["intent"] == "compare"
    assert result["retrieval"]["used"] is False
    assert [p["name"] for p in result["resolved_places"]] == ["Montclair", "Bloomfield"]
    assert "Median Rent: $2,041 (2023)" in result["answer"]
    assert "Median Rent: $1,712 (2023)" in result["answer"]


def test_why_comparison_keeps_sql_figures_and_checks_the_explanation(db):
    result = answer_question(db, "Why do Hoboken and Bayonne have the same employment?", llm=InventingLLM())
    assert result["intent"] == "compare"
    # Figures from SQL first, then the checked explanation.
    assert result["answer"].startswith("Hoboken: Employment (Countywide): 351,011 (2023)")
    assert result["retrieval"]["used"] is True
    assert "meth:bls_geography" in result["retrieval"]["chunks"]
    assert result["numeric_check"] == "failed_fallback"
    assert "12,345" not in result["answer"]


def test_why_comparison_keeps_sql_figures_during_retrieval_outage(db):
    class BrokenEmbedder:
        def embed(self, texts):
            raise ConnectionError("offline")

    result = answer_question(
        db, "Why do Hoboken and Bayonne have the same employment?", embedder=BrokenEmbedder()
    )
    assert result["grounded"] is True
    assert all(citation["kind"] == "direct_query" for citation in result["citations"][:2])
    assert "351,011" in result["answer"]


def test_historical_causal_answer_cites_exact_year_and_discloses_the_limit(db):
    result = answer_question(db, "Why did rent rise in Montclair in 2020?")
    assert result["grounded"] is True
    assert "cannot establish their cause" in result["answer"]
    assert "2023" not in result["answer"]
    assert result["citations"][0]["periods"] == [2020]


def test_methodology_cannot_displace_requested_observation(db):
    class MissingObservation:
        name = "missing-observation"

        def generate(self, system, user):
            assert len(json.loads(user)["required_ids"]) == 2
            return '["e1"]'

    result = answer_question(
        db, "Why did Montclair median rent change in the ACS estimates?", llm=MissingObservation()
    )
    assert result["grounded"] is True
    assert result["numeric_check"] == "failed_fallback"
    assert any(c["fips"] == "3401347500" for c in result["citations"])
    assert "cannot establish their cause" in result["answer"]
