from app.rag.answer import answer_question
from app.rag.embeddings import HashingEmbedder
from app.rag.llm import ExtractiveLLM
from app.rag.resolver import resolve_places, strip_places
from app.rag.retrieval import retrieve


def test_causal_rent_question_does_not_get_commuting_or_labor_evidence(db):
    result = answer_question(db, "Why are rents in Jersey City what they are?", llm=ExtractiveLLM())
    assert result["grounded"]
    assert result["retrieval"]["chunks"] == ["fact:3401736000:housing"]
    assert result["citations"][0]["metric_keys"] == ["median_rent"]
    assert "commute" not in result["answer"].lower()
    assert "cannot establish" in result["answer"].lower()
    assert "cause" in result["answer"].lower()


def test_named_town_does_not_ground_an_off_topic_why_question(db):
    result = answer_question(db, "Why is the sky blue in Montclair?", llm=ExtractiveLLM())
    assert not result["grounded"]
    assert result["citations"] == []


def test_countywide_comparison_only_retrieves_labor_evidence(db):
    result = answer_question(db, "Why do Hoboken and Bayonne have the same employment?", llm=ExtractiveLLM())
    assert set(result["retrieval"]["chunks"]) == {
        "fact:3401732250:employment",
        "fact:3401703580:employment",
        "meth:bls_geography",
    }


def test_specific_reporting_period_exposes_candidate_metadata_without_latest_card_text(db):
    question = "Explain the median rent in Montclair in 2020"
    places = resolve_places(db, question)
    hits, _, _ = retrieve(
        db, question, strip_places(question, places), places, HashingEmbedder(), period=2020
    )
    assert [hit.row.chunk_id for hit in hits] == ["fact:3401347500:housing"]
    assert hits[0].row.text == ""
    assert hits[0].as_citation()["periods"] == [2020]
