"""Resolve what evidence may answer a question before ranking passages."""

from __future__ import annotations

import json
import logging
import re
from dataclasses import replace

from . import store
from .embeddings import get_embedder
from .query_router import detect_categories, detect_metrics, overview_categories

logger = logging.getLogger(__name__)
_YEARS = re.compile(r"\b(?:19|20)\d{2}\b")
_GENERAL_OVERVIEW = re.compile(
    r"^(?:tell me about|give me an overview of|overview of|what(?: is|'s) going on(?: in)?|"
    r"how(?: is|'s)(?: doing)?|what about|describe|summary of|(?:give me )?a summary of)$"
)

# These patterns describe the subjects of reviewed articles. Generic words
# such as "why" and "data" alone do not authorize an unrelated article.
_METHOD_TOPICS = {
    "meth:provenance": r"\b(?:provenance|simulated|demo(?:nstration)? data|real data|measured data)\b",
    "meth:acs_estimates": (
        r"\b(?:margins? of error|(?:acs|survey) estimates?|five year estimates?|5 year estimates?|"
        r"single year s? change|year to year noise|overlapping (?:survey|estimates?))\b"
    ),
    "meth:changes": (
        r"\b(?:baseline|percent(?:age)? changes?|changes? over time|start from an earlier year|"
        r"compar(?:e|ed|ison)\b.*\b(?:reporting period|annual measures)|"
        r"annual measures\b.*\bcompar(?:e|ed|ison))\b"
    ),
}


def methodology_ids(text: str, metric_keys: list[str]) -> list[str]:
    ids = [chunk_id for chunk_id, pattern in _METHOD_TOPICS.items() if re.search(pattern, text)]
    geography = re.search(r"\b(?:census geography|county subdivisions?|fips)\b", text)
    omissions = re.search(
        r"\b(?:municipalit\w*|boroughs?|townships?)\b.*\b(?:absent|missing|omitted)\b", text
    )
    if geography or omissions:
        ids.append("meth:census_geography")
    labor = {"employment", "unemployment_rate"}.intersection(metric_keys)
    labor_scope = re.search(r"\b(?:county|countywide|same|match(?:es)?|identical|equal|reported)\b", text)
    if labor and labor_scope:
        ids.append("meth:bls_geography")
    return ids


def _scope_fact(hit: store.Retrieved, metrics: list[str], period: int | None) -> store.Retrieved | None:
    """Keep only the relevant metric sentences from an eligible category card.

    Existing cards encode one sentence per metric in sorted metric-key order.
    Keep conservative source/provenance metadata for the whole card until
    observation-level sources are available to the answer renderer.
    """
    if not metrics and period is None:
        return hit
    row = hit.row
    keys = json.loads(row.metric_keys)
    if period is not None:
        # Metadata admits a candidate for exact SQL verification. The text
        # of a category card always describes its latest reporting window.
        eligible_metrics = [key for key in keys if not metrics or key in metrics]
        return store.Retrieved(
            replace(row, text="", metric_keys=json.dumps(eligible_metrics), periods=json.dumps([period])),
            hit.score,
        )
    name = re.escape(row.location_name or "")
    sentences = re.split(rf"(?<=\.) (?={name} |Note:)", row.text)
    sentences = [sentence for sentence in sentences if sentence.startswith(f"{row.location_name} ")]
    if len(sentences) != len(keys):
        return None
    selected = {key: sentence for key, sentence in zip(keys, sentences, strict=True) if key in metrics}
    if not selected:
        return None
    text = " ".join(selected.values())
    periods = sorted({int(year) for year in _YEARS.findall(text)})
    return store.Retrieved(
        replace(row, text=text, metric_keys=json.dumps(list(selected)), periods=json.dumps(periods)),
        hit.score,
    )


def retrieve(db, question, topic, places, embedder, categories=None, period=None):
    topic = " ".join(topic.split())
    metrics = [] if overview_categories(topic) else detect_metrics(topic)
    categories = categories or detect_categories(topic)
    method_ids = methodology_ids(topic, metrics)
    # A named municipality merely identifies geography. It cannot turn a
    # question on a different subject into a supported civic statistic.
    overview = bool(_GENERAL_OVERVIEW.fullmatch(topic.strip()))
    if not method_ids and (not places or not (categories or metrics or overview)):
        return [], False, None

    if embedder is None:
        try:
            embedder = get_embedder()
        except ValueError:
            logger.warning("Ask uses lexical retrieval: embedding provider configuration is unavailable")
    query = store.prepare_search(db, embedder, topic or question)
    hits = []
    if method_ids:
        hits.extend(store.search(query, kinds=["methodology"], chunk_ids=method_ids))

    # A methodology question with no tracked local metric has no town facts
    # to show, even if it mentions a municipality as an example.
    if not places or not (metrics or categories or overview):
        return hits, bool(hits), query.ranking

    # A broad overview needs a stable set of representative categories. The
    # generic phrase in the question provides no meaningful topic ranking.
    if overview and not categories and not metrics:
        categories = ["population", "housing", "employment"]

    for place in places:
        fact_hits = store.search(
            query,
            top_k=2 if len(places) > 1 else 3,
            fips_filter=[place.fips],
            kinds=["fact_card"],
            metric_keys=metrics,
            categories=categories if not metrics else None,
            period=period,
        )
        hits.extend(scoped for hit in fact_hits if (scoped := _scope_fact(hit, metrics, period)))
    return hits, any(hit.row.kind == "methodology" for hit in hits), query.ranking
