"""
Corpus construction.

CivicLens has no prose to retrieve over. Its data is numeric time series,
and naive chunk-and-embed over numbers retrieves badly. So the corpus is
built in two deterministic passes:

1. Fact cards, templated directly from the metrics table. One card per
   (location, category). Every number in a card comes from a real row, and
   the card carries the FIPS, metric keys, periods, sources and provenance
   needed to cite it back.

2. Methodology documents, hand-written, explaining what the metrics mean
   and where the data has known limits. These are what let the assistant
   answer "why does Princeton look odd" without inventing a reason.

Because pass 1 is generated from the database, the corpus can never drift
from the numbers the rest of the API serves. Rebuild it whenever data is
refreshed.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from .. import models
from ..census_caps import bound, capped

CATEGORY_TITLES = {
    "housing": "Housing",
    "employment": "Employment",
    "safety": "Safety",
    "population": "Population and income",
    "transportation": "Transportation",
}


@dataclass
class Chunk:
    """One retrievable unit, with everything needed to cite it."""

    chunk_id: str
    kind: str  # "fact_card" | "methodology"
    text: str
    fips: str | None = None
    location_name: str | None = None
    category: str | None = None
    metric_keys: list[str] = field(default_factory=list)
    periods: list[int] = field(default_factory=list)
    sources: list[str] = field(default_factory=list)
    source_urls: list[str] = field(default_factory=list)
    provenance: str = "measured"  # "measured" | "simulated" | "mixed" | "n/a"


def _fmt(value: float, unit: str | None, metric_key: str | None = None) -> str:
    side = capped(metric_key, value) if metric_key else None
    if side:
        limit = _fmt(bound(value, side), unit)
        return f"{limit} or more" if side == "above" else f"less than {limit}"
    if unit == "$":
        return f"${value:,.0f}"
    if unit == "%":
        return f"{value:.1f}%"
    if unit == "count":
        return f"{value:,.0f}"
    if unit == "min":
        return f"{value:.0f} min"
    if unit == "per 1,000":
        return f"{value:.1f} per 1,000"
    return f"{value:,.2f}"


def _resolve_provenance(values: list[str]) -> str:
    distinct = set(values)
    if not distinct:
        return "n/a"
    if len(distinct) == 1:
        return distinct.pop()
    return "mixed"


def build_fact_cards(db: Session) -> list[Chunk]:
    """One card per (location, category), templated from real rows."""
    locations = db.query(models.Location).order_by(models.Location.fips).all()
    chunks: list[Chunk] = []
    # One query for every observation rather than one per location.
    metrics_by_location: dict[int, list[models.Metric]] = defaultdict(list)
    for row in db.query(models.Metric).order_by(models.Metric.metric_key, models.Metric.period):
        metrics_by_location[row.location_id].append(row)

    for loc in locations:
        rows = metrics_by_location[loc.id]
        by_category: dict[str, list[models.Metric]] = defaultdict(list)
        for r in rows:
            by_category[r.category].append(r)

        for category, cat_rows in sorted(by_category.items()):
            by_key: dict[str, list[models.Metric]] = defaultdict(list)
            for r in cat_rows:
                by_key[r.metric_key].append(r)

            where = f"{loc.name}, {loc.state}"
            if loc.county:
                where += f" ({loc.county} County)"
            lines = [f"{where}. {CATEGORY_TITLES.get(category, category.title())} indicators."]

            metric_keys, periods, sources, urls, provs = [], [], [], [], []
            for key, series in sorted(by_key.items()):
                series.sort(key=lambda r: r.period)
                first, last = series[0], series[-1]
                # Every sentence names the municipality. Retrieval pulls
                # sentences out of their card, and "Employment in 2025 was
                # 41,127" is useless once separated from the heading that
                # said which town it belonged to. Chunks have to survive
                # being read in isolation.
                sentence = (
                    f"{loc.name} {last.label.lower()} in {last.period} was "
                    f"{_fmt(last.value, last.unit, key)}"
                )
                if (
                    first.period != last.period
                    and first.value
                    and not capped(key, first.value)
                    and not capped(key, last.value)
                ):
                    delta = ((last.value - first.value) / abs(first.value)) * 100
                    direction = "up" if delta >= 0 else "down"
                    sentence += (
                        f", {direction} {abs(delta):.1f}% from "
                        f"{_fmt(first.value, first.unit, key)} in {first.period}"
                    )
                lines.append(sentence + ".")

                metric_keys.append(key)
                periods.extend(r.period for r in series)
                for r in series:
                    if r.source:
                        sources.append(r.source)
                    if r.source_url:
                        urls.append(r.source_url)
                    provs.append(r.provenance or "measured")

            provenance = _resolve_provenance(provs)
            if provenance in ("simulated", "mixed"):
                lines.append(
                    "Note: some or all values in this card are simulated demonstration "
                    "data, not measured observations."
                )

            chunks.append(
                Chunk(
                    chunk_id=f"fact:{loc.fips}:{category}",
                    kind="fact_card",
                    text=" ".join(lines),
                    fips=loc.fips,
                    location_name=loc.name,
                    category=category,
                    metric_keys=sorted(set(metric_keys)),
                    periods=sorted(set(periods)),
                    sources=sorted(set(sources)),
                    source_urls=sorted(set(urls)),
                    provenance=provenance,
                )
            )

    return chunks


CHANGES_DOC = (
    "CivicLens reports change over time by comparing two observations from the same source. "
    "American Community Survey figures are five-year estimates, so a change compares the latest "
    "estimate with the one five years earlier, two periods that share no survey years. For "
    "example 2020 to 2024 is compared with 2015 to 2019. Annual measures, which are county "
    "employment and unemployment, property tax bills and housing construction counts, compare "
    "calendar years. When the exact baseline year is missing, the nearest earlier observation "
    "is used and the period actually used is shown with the change, so a change is never "
    "measured over a shorter window than stated. A percent change from a baseline of zero is "
    "undefined and is not reported. When towns are compared, each indicator uses a reporting "
    "period every selected town shares, so their figures and percent changes line up."
)


def build_methodology_docs() -> list[Chunk]:
    """Hand-written documents covering metric definitions and known data limits.
    These encode the real engineering tradeoffs made while building the ingestion
    layer, so the assistant can explain them instead of guessing."""
    docs: list[tuple[str, str, str]] = [
        (
            "meth:changes",
            "How changes over time are measured",
            CHANGES_DOC,
        ),
        (
            "meth:bls_geography",
            "Why employment data is countywide",
            "Employment and unemployment figures in CivicLens come from the Bureau of Labor "
            "Statistics Local Area Unemployment Statistics program. BLS area codes below the "
            "county level are opaque and cannot be derived deterministically from a municipality "
            "name or FIPS code, so city-level lookups are unreliable. CivicLens therefore reports "
            "employment and unemployment at the county level and labels those figures Countywide. "
            "This means two municipalities in the same county share identical employment numbers. "
            "That is expected behavior, not a bug, and it is a deliberate tradeoff of precision "
            "for correctness.",
        ),
        (
            "meth:census_geography",
            "Census geography resolution",
            "CivicLens uses Census county subdivisions as the geography for New Jersey municipalities. "
            "The Census place endpoint omits townships and includes Census-designated places. "
            "Each municipality is identified by its FIPS code, so towns that share a name stay separate.",
        ),
        (
            "meth:acs_estimates",
            "What ACS 5-year estimates actually are",
            "Housing, income, population and commute figures come from the American Community Survey "
            "5-year estimates. Each release pools five years of survey responses, so a value labeled "
            "2023 reflects conditions across roughly 2019 through 2023, not that single year. "
            "Consecutive ACS 5-year releases overlap by four years of sample. Compare two "
            "non-overlapping five-year periods to measure a change over time. "
            "ACS estimates also carry margins of error that widen considerably for smaller municipalities.",
        ),
        (
            "meth:provenance",
            "Measured versus simulated data",
            "Every metric observation in CivicLens carries a provenance flag on the individual row. "
            "A value marked measured comes from Census, BLS, or a published New Jersey state source. A value marked "
            "simulated was produced by the seed script, which generates realistic demonstration data "
            "so the application runs end to end without API keys. Provenance is tracked per row rather "
            "than per series because a metric can be measured for recent years and backfilled for older "
            "ones, which makes a single series-level label wrong. Any answer that draws on simulated "
            "values must say so explicitly.",
        ),
        (
            "meth:not_tracked",
            "What CivicLens does not track",
            "CivicLens does not report crime, individual building permit counts, or transit ridership. "
            "The housing indicators count units authorized and certified for occupancy, "
            "using published New Jersey figures where a town reported them. For getting around, CivicLens "
            "reports the share of workers commuting by public transit and the average commute time, "
            "both from the American Community Survey for every municipality.",
        ),
    ]
    return [
        Chunk(chunk_id=cid, kind="methodology", text=f"{title}. {body}", provenance="n/a")
        for cid, title, body in docs
    ]


def build_corpus(db: Session) -> list[Chunk]:
    return build_fact_cards(db) + build_methodology_docs()
