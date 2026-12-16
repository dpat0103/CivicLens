from scripts.eval_ask import CASES, Case, grade, summarize


def test_eval_separates_calibration_and_held_out_prompts():
    assert len({case.question for case in CASES}) == len(CASES)
    assert {case.held_out for case in CASES} == {False, True}


def test_eval_checks_the_sources_actually_attached_to_a_finding():
    case = Case("Rent?", "lookup", (r"[$]1000",), evidence=("median_rent",))
    answer = {
        "answer": "Rent was $1000.",
        "intent": "lookup",
        "grounded": True,
        "resolved_places": [{"fips": "12345"}],
        "findings": [{"text": "Rent was $1000.", "citation_ids": ["wrong"]}],
        "citations": [
            {"chunk_id": "right", "fips": "12345", "metric_keys": ["median_rent"], "sources": ["Fixture"]}
        ],
    }
    assert not grade(case, answer)["evidence_coverage"]
    assert not grade(case, answer)["citation_faithfulness"]
    answer["findings"][0]["citation_ids"] = ["right"]
    assert all(grade(case, answer).values())


def test_eval_counts_unsupported_answers_separately():
    row = {
        "split": "held_out",
        "expected_grounded": False,
        "scores": {"abstention": False},
        "latency_ms": 1.0,
    }
    scores = summarize([row])["held_out"]
    assert scores["unsupported_grounded"] == 1
    assert scores["supported_answer_rate"] is None
