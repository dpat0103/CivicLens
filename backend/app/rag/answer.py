"""
Answer orchestration.

Flow:
    resolve places -> route intent -> answer

LOOKUP and COMPARE are served straight from SQL. EXPLANATORY and METHODOLOGY
go through FIPS-filtered retrieval into a generation model that is only ever
shown retrieved text. UNSUPPORTED refuses.

Every response carries the retrieved chunk ids, the resolved FIPS codes and
the provenance of the underlying rows, so any answer can be traced back to
the records that produced it.
"""

from __future__ import annotations

import logging
import re
from collections import defaultdict

from sqlalchemy.orm import Session

from .. import models
from ..series import build_series
from . import store
from .corpus import _fmt
from .embeddings import get_embedder
from .llm import SYSTEM_PROMPT, ExtractiveLLM, get_llm
from .numeric_check import ungrounded_numbers
from .query_router import Intent, asks_for_reason, route
from .resolver import resolve_places, strip_places

# Below this cosine score the retrieved context is treated as irrelevant and
# the endpoint refuses rather than generating. Tuned against the eval set in
# tests/test_retrieval_eval.py.
MIN_RETRIEVAL_SCORE = 0.12

logger = logging.getLogger(__name__)

# Reported on every response so the UI and logs can tell how the numbers in
# an answer were established.
#   not_applicable   no generated prose: SQL answers and refusals
#   passed           every number in the generated text is in the context
#   failed_fallback  the model introduced a number the context does not
#                    contain, so its answer was replaced by the extractive one
NUMERIC_NOT_APPLICABLE = "not_applicable"
NUMERIC_PASSED = "passed"
NUMERIC_FAILED_FALLBACK = "failed_fallback"


def _metric_rows(db: Session, fips: str, metric_keys: list[str]) -> dict[str, list[models.Metric]]:
    """Every requested series for one town, oldest period first, in one query."""
    rows = (
        db.query(models.Metric)
        .join(models.Location)
        .filter(models.Location.fips == fips, models.Metric.metric_key.in_(metric_keys))
        .order_by(models.Metric.period)
        .all()
    )
    by_key: dict[str, list[models.Metric]] = defaultdict(list)
    for row in rows:
        by_key[row.metric_key].append(row)
    return by_key


# Shown when a question falls outside the data. Concrete examples are far
# more useful than a list of every municipality held: the earlier version
# printed all 564 names, which buried the actual message and was unreadable.
SUGGESTED_QUESTIONS = [
    "What is the median rent in Montclair?",
    "Compare Princeton and Trenton",
    "Why is employment reported countywide?",
]


def _refusal(question: str, reason: str, db: Session, suggestions: list[str] | None = None) -> dict:
    return {
        "question": question,
        "intent": Intent.UNSUPPORTED.value,
        "answer": reason,
        "grounded": False,
        "citations": [],
        "resolved_places": [],
        "provenance": "n/a",
        "suggestions": suggestions or SUGGESTED_QUESTIONS,
        "retrieval": {"used": False, "chunks": []},
        "numeric_check": NUMERIC_NOT_APPLICABLE,
    }


# Why each untracked topic is missing, and what CivicLens does hold that is
# closest to it.
UNTRACKED_EXPLANATIONS = {
    "crime": ("crime", "What is the poverty rate in {place}?"),
    "building permits": ("building permits", "What is the median home value in {place}?"),
    "transit ridership": ("transit ridership", "What share of workers commute by transit in {place}?"),
}


def _untracked_refusal(question: str, topics: list[str], places, db: Session) -> dict:
    names = [UNTRACKED_EXPLANATIONS[t][0] for t in topics]
    listed = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " or " + names[-1]
    place = places[0].name if places else "Hoboken"
    suggestions = [UNTRACKED_EXPLANATIONS[t][1].format(place=place) for t in topics]
    suggestions.append(f"Tell me about housing in {place}")
    return _refusal(
        question,
        f"CivicLens does not track {listed}. No source offers it for every New Jersey "
        "municipality through an API, and a figure held for only some towns cannot be "
        "compared across the state, so it is left out rather than partially covered.",
        db,
        suggestions=suggestions,
    )


def _provenance_note(provenances: set[str]) -> str:
    if provenances == {"simulated"}:
        return (
            " These figures are simulated demonstration data, not measured "
            "observations from the Census or BLS."
        )
    if "simulated" in provenances:
        return (
            " Some of the figures above are simulated demonstration data rather "
            "than measured observations."
        )
    return ""


def _answer_lookup(db: Session, question: str, places, metric_keys, year: int | None) -> dict:
    """No model touches this path. Values come from SQL and formatting only."""
    place = places[0]
    sentences, citations, provenances = [], [], set()

    series_by_key = _metric_rows(db, place.fips, metric_keys)
    for key in metric_keys:
        rows = series_by_key.get(key, [])
        if year is not None:
            rows = [row for row in rows if row.period == year]
        if not rows:
            continue
        latest = rows[-1]
        series = build_series(
            [(r.period, r.value) for r in rows],
            latest.category,
            key,
            latest.label,
            latest.unit,
            latest.source,
        )
        sentence = (
            f"{latest.label} in {place.name} was {_fmt(latest.value, latest.unit, key)} "
            f"in {latest.period}"
        )
        change = series.get("change_3y_pct")
        if change is not None:
            sentence += f", a change of {change:+.1f}% since {series['baseline_3y_period']}"
        sentences.append(sentence + ".")

        for r in rows:
            provenances.add(r.provenance or "measured")
        citations.append(
            {
                "chunk_id": f"sql:{place.fips}:{key}",
                "kind": "direct_query",
                "fips": place.fips,
                "location_name": place.name,
                "category": latest.category,
                "metric_keys": [key],
                "periods": [r.period for r in rows],
                "sources": sorted({r.source for r in rows if r.source}),
                "source_urls": sorted({r.source_url for r in rows if r.source_url}),
                "provenance": sorted({r.provenance or "measured" for r in rows}),
                "score": None,
            }
        )

    if not sentences:
        return _refusal(
            question,
            f"No data held for that indicator in {place.name}" + (f" for {year}." if year else "."),
            db,
            suggestions=[
                f"What is the population of {place.name}?",
                f"What is the median rent in {place.name}?",
            ],
        )

    answer = " ".join(sentences) + _provenance_note(provenances)
    return {
        "question": question,
        "intent": Intent.LOOKUP.value,
        "answer": answer,
        "grounded": True,
        "citations": citations,
        "resolved_places": [{"fips": place.fips, "name": place.name}],
        "provenance": "simulated" if "simulated" in provenances else "measured",
        "retrieval": {"used": False, "chunks": []},
        "numeric_check": NUMERIC_NOT_APPLICABLE,
    }


def _answer_compare(db: Session, question: str, places, metric_keys, year: int | None) -> dict:
    keys = metric_keys or ["population", "median_rent", "median_household_income"]
    selected = [place.fips for place in places]
    rows = (
        db.query(models.Location.fips, models.Metric)
        .join(models.Metric)
        .filter(models.Location.fips.in_(selected), models.Metric.metric_key.in_(keys))
        .all()
    )
    history = defaultdict(dict)
    for fips, metric in rows:
        history[fips, metric.metric_key][metric.period] = metric

    periods = {}
    for key in keys:
        shared = set.intersection(*(set(history[fips, key]) for fips in selected))
        if year is not None:
            periods[key] = year if year in shared else None
        else:
            periods[key] = max(shared, default=None)

    comparable = [key for key in keys if periods[key] is not None]
    if not comparable:
        window = f"in {year}" if year is not None else "for a shared reporting period"
        return _refusal(question, f"There are no comparable observations for those towns {window}.", db)

    lines, citations, provenances = [], [], set()
    for place in places:
        observations = [history[place.fips, key][periods[key]] for key in comparable]
        parts = [
            f"{row.label}: {_fmt(row.value, row.unit, row.metric_key)} ({row.period})" for row in observations
        ]
        lines.append(f"{place.name}: " + ", ".join(parts) + ".")
        row_provenances = {row.provenance or "simulated" for row in observations}
        provenances.update(row_provenances)
        citations.append(
            {
                "chunk_id": f"sql:{place.fips}:compare",
                "kind": "direct_query",
                "fips": place.fips,
                "location_name": place.name,
                "category": None,
                "metric_keys": comparable,
                "periods": sorted({row.period for row in observations}),
                "sources": sorted({row.source for row in observations if row.source}),
                "source_urls": sorted({row.source_url for row in observations if row.source_url}),
                "provenance": sorted(row_provenances),
                "score": None,
            }
        )
    if len(comparable) < len(keys):
        lines.append("Some requested indicators lack observations for a shared reporting period.")
    return {
        "question": question,
        "intent": Intent.COMPARE.value,
        "answer": " ".join(lines) + _provenance_note(provenances),
        "grounded": True,
        "citations": citations,
        "resolved_places": [{"fips": p.fips, "name": p.name} for p in places],
        "provenance": "simulated" if "simulated" in provenances else "measured",
        "retrieval": {"used": False, "chunks": []},
        "numeric_check": NUMERIC_NOT_APPLICABLE,
    }


def _retrieve(db, question, places, intent, embedder, categories=None):
    """Retrieve with guaranteed coverage of every named place.

    A single global top-k fails on comparative questions. Asking why Camden
    differs from Jersey City can fill every slot with methodology notes and
    crowd out the municipal fact cards entirely, so the answer ends up
    explaining the method without ever mentioning either place.

    So slots are reserved per place: each named municipality contributes its
    own best chunks, and the remainder is filled from the unfiltered pool for
    the general context (methodology, definitions, caveats).
    """
    query_vec = embedder.embed([question])[0]

    # A methodology question with no place named should not pull municipal
    # fact cards at all. They add noise and drag simulated provenance onto an
    # answer that is purely about how the system works.
    if intent is Intent.METHODOLOGY and not places:
        return store.search(db, query_vec, top_k=3, kinds=["methodology"], query_text=question)

    if not places:
        return store.search(db, query_vec, top_k=4, query_text=question)

    hits, seen = [], set()
    # Fewer, better chunks. Six fact cards produced answers nobody finished
    # reading, and the extra context did not improve them.
    per_place = 2 if len(places) > 1 else 3
    for place in places:
        for hit in store.search(
            db, query_vec, top_k=per_place, fips_filter=[place.fips], kinds=["fact_card"], query_text=question
        ):
            if hit.row.chunk_id not in seen:
                seen.add(hit.row.chunk_id)
                hits.append(hit)

    # Methodology only for questions that actually ask for a reason. An
    # overview request ("tell me about housing in Montclair") wants figures,
    # and a methodology chunk just adds a sentence about Census geography
    # that has nothing to do with the answer.
    if asks_for_reason(question):
        for hit in store.search(db, query_vec, top_k=1, kinds=["methodology"], query_text=question):
            if hit.row.chunk_id not in seen:
                seen.add(hit.row.chunk_id)
                hits.append(hit)

    if categories:
        # "Tell me about housing" should not answer with employment figures.
        wanted = set(categories)
        filtered = [h for h in hits if h.row.kind != "fact_card" or h.row.category in wanted]
        if any(h.row.kind == "fact_card" for h in filtered):
            hits = filtered

    return sorted(hits, key=lambda h: h.score, reverse=True)


def _answer_via_retrieval(db, question, places, intent, embedder, llm, categories=None) -> dict:
    fips_filter = [p.fips for p in places]
    hits = _retrieve(db, question, places, intent, embedder, categories)

    if not hits:
        return _refusal(question, "Nothing relevant found in the indexed data.", db)

    # The floor is checked against the single best hit, not applied to every
    # chunk. Fact cards and methodology documents have very different score
    # distributions -- cards are mostly numbers and labels, documents are
    # prose -- so one global cutoff prunes every card and leaves an answer
    # that explains the methodology without ever mentioning the place asked
    # about. The floor's job is to catch questions nothing in the corpus
    # addresses, and the best hit is the right signal for that.
    if max(h.score for h in hits) < MIN_RETRIEVAL_SCORE:
        return _refusal(question, "Nothing relevant found in the indexed data.", db)

    # Place-scoped chunks were selected by an explicit FIPS filter, so their
    # topical relevance is established by metadata rather than by cosine
    # score. Keep them. Prune only unfiltered chunks that fall below the floor.
    hits = [h for h in hits if h.row.fips in fips_filter or h.score >= MIN_RETRIEVAL_SCORE]

    # If the question named a place, at least one hit must actually be about
    # that place. Methodology docs alone are not grounds to answer a
    # place-specific question.
    if places and not any(h.row.fips in fips_filter for h in hits):
        return _refusal(
            question,
            f"No indexed records for {places[0].name} cover that topic.",
            db,
            suggestions=[
                f"Tell me about housing in {places[0].name}",
                f"What is the population of {places[0].name}?",
            ],
        )

    ordered = hits
    if intent is Intent.EXPLANATORY:
        # Put methodology ahead of municipal figures. A "why" question wants
        # the reason first; the numbers are supporting detail. Ranked purely
        # by relevance the fact cards win on term overlap and the answer
        # ends up restating the observation instead of explaining it.
        ordered = [h for h in hits if h.row.kind == "methodology"] + [
            h for h in hits if h.row.kind != "methodology"
        ]

    context = "\n---\n".join(h.row.text for h in ordered)
    user = f"CONTEXT:\n{context}\n\nQUESTION: {question}"
    try:
        answer = llm.generate(SYSTEM_PROMPT, user)
        generator = llm.name
    except Exception:
        # A provider outage or timeout should cost answer quality, not the
        # request. The extractive generator needs no network and can only
        # repeat retrieved sentences, so it is always a safe substitute.
        logger.exception("generator %s failed; using extractive fallback", llm.name)
        llm = ExtractiveLLM()
        answer = llm.generate(SYSTEM_PROMPT, user)
        generator = llm.name

    # Routing keeps value questions away from the model, but the context
    # here is full of figures and a model can still misquote one. Every
    # number in the answer must appear in what the model was shown;
    # otherwise the answer is discarded for the extractive one, which can
    # only repeat retrieved sentences.
    ungrounded = ungrounded_numbers(answer, context)
    if ungrounded:
        logger.warning(
            "generated answer contained numbers absent from its context %s; "
            "replaced with extractive fallback (question=%r, generator=%s)",
            ungrounded,
            question,
            generator,
        )
        fallback = ExtractiveLLM()
        answer = fallback.generate(SYSTEM_PROMPT, user)
        generator = fallback.name
        numeric_check = NUMERIC_FAILED_FALLBACK
    else:
        numeric_check = NUMERIC_PASSED

    provenances = {h.row.provenance for h in hits} - {"n/a"}
    if "simulated" in provenances and "simulated" not in answer.lower():
        answer += _provenance_note(provenances)

    if not provenances:
        # Every chunk was a methodology document, so no observation underlies
        # this answer and claiming "measured" would overstate it.
        resolved_provenance = "n/a"
    elif "simulated" in provenances:
        resolved_provenance = "simulated"
    else:
        resolved_provenance = "measured"

    return {
        "question": question,
        "intent": intent.value,
        "answer": answer,
        "grounded": True,
        "citations": [h.as_citation() for h in hits],
        "resolved_places": [{"fips": p.fips, "name": p.name} for p in places],
        "provenance": resolved_provenance,
        "retrieval": {
            "used": True,
            "chunks": [h.row.chunk_id for h in hits],
            "top_score": round(hits[0].score, 4),
            "generator": generator,
        },
        "numeric_check": numeric_check,
    }


def _append_explanation(result: dict, db, question, places, embedder, llm) -> None:
    """Add a retrieved explanation after SQL comparison figures.

    A question like "why do Hoboken and Bayonne have the same employment"
    names places and a metric, so its figures come from SQL. The "why" part
    is still worth answering from the methodology notes. That explanation
    goes through the same numeric check as any generated answer, and is
    dropped silently if retrieval finds nothing relevant: the figures stand
    on their own.
    """
    explanation = _answer_via_retrieval(db, question, places, Intent.EXPLANATORY, embedder, llm)
    if not explanation["grounded"]:
        return
    result["answer"] = f"{result['answer']} {explanation['answer']}"
    result["citations"] = result["citations"] + explanation["citations"]
    result["retrieval"] = explanation["retrieval"]
    result["numeric_check"] = explanation["numeric_check"]


def answer_question(db: Session, question: str, embedder=None, llm=None) -> dict:
    question = (question or "").strip()
    if not question:
        return _refusal("", "Enter a question to get started.", db)

    embedder = embedder or get_embedder()
    llm = llm or get_llm()

    places = resolve_places(db, question)
    # Route on text with place names removed, so municipality names cannot
    # be mistaken for metric keywords.
    routed = route(strip_places(question, places), len(places))

    requested_years = {int(value) for value in re.findall(r"\b(?:19|20)\d{2}\b", question)}
    if len(requested_years) > 1:
        return _refusal(
            question, "Ask about one reporting year at a time, or open a town report to see its history.", db
        )
    year = next(iter(requested_years), None)
    if routed.intent is Intent.LOOKUP:
        return _answer_lookup(db, question, places, routed.metric_keys, year)
    if routed.intent is Intent.COMPARE:
        result = _answer_compare(db, question, places, routed.metric_keys, year)
        if routed.explain and year is None and result["grounded"]:
            _append_explanation(result, db, question, places, embedder, llm)
        return result
    if year is not None and routed.intent in (Intent.EXPLANATORY, Intent.METHODOLOGY):
        return _refusal(question, "For a specific year, ask for an indicator and a town name.", db)
    if routed.untracked:
        return _untracked_refusal(question, routed.untracked, places, db)
    if routed.intent in (Intent.EXPLANATORY, Intent.METHODOLOGY):
        return _answer_via_retrieval(db, question, places, routed.intent, embedder, llm, routed.categories)
    if places:
        return _refusal(
            question,
            f"{places[0].name} is in the dataset, but that question is not about "
            f"an indicator CivicLens tracks.",
            db,
            suggestions=[
                f"What is the median rent in {places[0].name}?",
                f"What is the population of {places[0].name}?",
            ],
        )
    return _refusal(
        question,
        "That question is outside the CivicLens dataset, which covers housing, "
        "income, employment, education and commuting in New Jersey.",
        db,
    )
