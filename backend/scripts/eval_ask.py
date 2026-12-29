"""Evaluate Ask responses on synthetic fixtures or an explicitly selected fixture endpoint."""

import argparse
import json
import re
from dataclasses import dataclass
from statistics import median
from time import perf_counter
from urllib.request import Request, urlopen


@dataclass(frozen=True)
class Case:
    question: str
    intent: str
    required: tuple[str, ...] = ()
    avoid: tuple[str, ...] = ()
    evidence: tuple[str, ...] = ()
    ground: bool = True
    clarify: bool = False
    held_out: bool = True


CASES = (
    Case(
        "What is the median rent in Montclair?",
        "lookup",
        (r"\$2,041", r"2023"),
        evidence=("median_rent",),
        held_out=False,
    ),
    Case(
        "Tell me about housing in Montclair",
        "explanatory",
        (r"rent",),
        avoid=(r"countywide employment",),
        evidence=("housing",),
        held_out=False,
    ),
    Case(
        "Why are rents in Jersey City what they are?",
        "explanatory",
        (r"rent", r"(cannot|can't|does not) (explain|establish|show|tell)"),
        (r"commute", r"BLS"),
        ("median_rent",),
        held_out=False,
    ),
    Case(
        "How has rent changed in Montclair since 2019?",
        "lookup",
        (r"\$1,779", r"\$2,041", r"2019", r"2023"),
        evidence=("median_rent",),
        held_out=False,
    ),
    Case(
        "Why do jobless figures match across nearby towns?",
        "methodology",
        (r"county",),
        (r"American Community Survey",),
        ("meth:bls_geography",),
        held_out=False,
    ),
    Case(
        "What was median rent in Princeton in 2020?",
        "lookup",
        (r"2020", r"Princeton"),
        (r"2023",),
        ("median_rent",),
    ),
    Case(
        "Which is cheaper to rent in, Montclair or Bloomfield?",
        "compare",
        (r"Bloomfield.{0,55}(lower|less|cheaper)|(?:lower|less|cheaper).{0,55}Bloomfield", r"\$329"),
        evidence=("3401347500", "3401306260", "median_rent"),
    ),
    Case(
        "Compare housing in Montclair and Bloomfield",
        "compare",
        (r"Montclair", r"Bloomfield", r"rent"),
        (r"\bpopulation\b",),
        ("3401347500", "3401306260", "median_rent"),
    ),
    Case(
        "What can you tell me about commuting in Hoboken?",
        "explanatory",
        (r"Hoboken", r"commut"),
        (r"rent",),
        ("transportation",),
    ),
    Case(
        "Why do Bayonne and Hoboken show identical unemployment rates?",
        "compare",
        (r"county", r"Bayonne", r"Hoboken"),
        evidence=("meth:bls_geography", "3401703580", "3401732250"),
    ),
    Case("What was Princeton's median rent in 2018?", "unsupported", (r"2018",), ground=False),
    Case(
        "How many people live in Washington Township?",
        "unsupported",
        (r"county",),
        ground=False,
        clarify=True,
    ),
    Case(
        "How many people live in Washington Township (Warren County)?",
        "lookup",
        (r"Washington Township",),
        evidence=("3404177240", "population"),
    ),
    Case("Why is the moon bright in Hoboken?", "unsupported", ground=False),
    Case("Who is the mayor of Newark?", "unsupported", ground=False),
)


def grade(case: Case, result: dict) -> dict[str, bool]:
    answer = result["answer"]
    citations = result["citations"]
    by_id = {citation["chunk_id"]: citation for citation in citations}
    findings = result.get("findings") or []
    cited = {key for finding in findings for key in finding["citation_ids"]}
    evidence = citations if not findings else [citation for key, citation in by_id.items() if key in cited]
    labels = {
        str(label)
        for citation in evidence
        for label in (
            citation["chunk_id"],
            citation.get("fips"),
            citation.get("category"),
            *citation["metric_keys"],
        )
        if label
    }
    places = {place["fips"] for place in result["resolved_places"]}
    return {
        "route": case.intent == result["intent"],
        "directness": all(re.search(pattern, answer, re.I) for pattern in case.required)
        and not any(re.search(pattern, answer, re.I) for pattern in case.avoid)
        and (not case.clarify or bool((result.get("clarification") or {}).get("choices"))),
        "evidence_coverage": set(case.evidence) <= labels and (case.ground or not citations),
        "citation_faithfulness": cited <= by_id.keys()
        and all(not c.get("fips") or c["fips"] in places for c in evidence)
        and all(c["sources"] for c in evidence),
        "abstention": case.ground == result["grounded"],
    }


def evaluate(ask, cases=CASES):
    results = []
    for case in cases:
        started = perf_counter()
        result = ask(case.question)
        marks = grade(case, result)
        results.append(
            {
                "question": case.question,
                "split": "held_out" if case.held_out else "calibration",
                "scores": marks,
                "expected_grounded": case.ground,
                "generator": result["retrieval"].get("generator"),
                "retrieval": result["retrieval"],
                "numeric_check": result["numeric_check"],
                "latency_ms": round((perf_counter() - started) * 1000, 2),
            }
        )
    return results


def summarize(results):
    report = {}
    for split in ("calibration", "held_out"):
        group = [row for row in results if row["split"] == split]
        if not group:
            continue
        supported = [row for row in group if row["expected_grounded"]]
        successes = sum(all(row["scores"].values()) for row in supported)
        report[split] = {
            "cases": len(group),
            "supported": len(supported),
            "supported_answer_rate": successes / len(supported) if supported else None,
            "unsupported_grounded": sum(
                not row["scores"]["abstention"] for row in group if not row["expected_grounded"]
            ),
            "median_latency_ms": median(row["latency_ms"] for row in group),
            "scores": {metric: sum(row["scores"][metric] for row in group) for metric in group[0]["scores"]},
        }
    return report


def fetch_ask(endpoint, question):
    request = Request(
        endpoint,
        data=json.dumps({"question": question}).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def offline_eval():
    # The shared fixture pins the database and both providers before app imports.
    from tests.conftest import _make_session, populate

    from app.rag import store
    from app.rag.answer import answer_question
    from app.rag.corpus import build_corpus
    from app.rag.embeddings import HashingEmbedder

    with _make_session() as db:
        populate(db)
        store.index_corpus(db, build_corpus(db), HashingEmbedder())
        answer_question(db, CASES[0].question)  # Exclude cold snapshot setup.
        return evaluate(lambda question: answer_question(db, question))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--endpoint", help="Full /ask URL for an instance loaded with the same synthetic fixtures"
    )
    args = parser.parse_args()
    results = (
        evaluate(lambda question: fetch_ask(args.endpoint, question)) if args.endpoint else offline_eval()
    )
    print(json.dumps({"summary": summarize(results), "results": results}, indent=2))


if __name__ == "__main__":
    main()
