"""
Municipality resolution.

Turning "how's Jersey City doing" into a FIPS code before retrieval runs is
what makes the metadata filter possible. Matching is longest-name-first
because New Jersey place names collide by substring: "Union City" contains
"Union", and matching greedily left to right would resolve the wrong place.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models
from .cache import SnapshotCache


@dataclass
class ResolvedPlace:
    fips: str
    name: str
    county: str | None
    matched_text: str


def _normalize(text: str) -> str:
    # Collapse whitespace so "Township (Warren County)" and "Township, Warren
    # County" normalize identically; punctuation otherwise leaves uneven gaps.
    return " ".join(re.sub(r"[^a-z0-9 ]+", " ", text.lower()).split())


@dataclass(frozen=True)
class _Place:
    fips: str
    name: str
    county: str | None
    needle: str


def _load_places(db: Session) -> list[_Place]:
    """Every location with its search form, longest name first so "Union City" wins over "Union"."""
    places = [
        _Place(loc.fips, loc.name, loc.county, f" {_normalize(loc.name)} ")
        for loc in db.query(models.Location).all()
    ]
    return sorted(places, key=lambda place: len(place.name), reverse=True)


_places_cache = SnapshotCache(
    select(
        func.count(models.Location.id),
        func.max(models.Location.id),
        func.sum(func.length(models.Location.name)),
    ),
    _load_places,
)


def resolve_places(db: Session, query: str) -> list[ResolvedPlace]:
    """Return every municipality mentioned in the query, in order of appearance."""
    return resolve_question_places(db, query)[0]


def resolve_question_places(db: Session, query: str) -> tuple[list[ResolvedPlace], dict | None]:
    haystack = f" {_normalize(query)} "

    candidates: list[tuple[int, ResolvedPlace]] = []
    consumed: list[tuple[int, int]] = []

    locations = _places_cache.get(db)
    for loc in locations:
        county_suffix = f" ({loc.county} County)"
        county = f" {_normalize(loc.county)} county " if loc.county else ""
        county_variant = loc.needle.removesuffix(county) + " in" + county
        needles = [loc.needle, county_variant] if loc.name.endswith(county_suffix) else [loc.needle]
        # Check every occurrence, not just the first: in "Union City and
        # Union" the first " union " sits inside the longer name already
        # matched, and the standalone mention comes later.
        occurrences = []
        for needle in needles:
            start = haystack.find(needle)
            while start != -1:
                occurrences.append((start, needle))
                start = haystack.find(needle, start + 1)
        for start, needle in sorted(occurrences):
            # Matching includes the surrounding spaces, so adjacent names
            # share a boundary space; compare spans without it.
            end = start + len(needle) - 1
            if not any(start < c_end and end > c_start for c_start, c_end in consumed):
                consumed.append((start, end))
                candidates.append(
                    (
                        start,
                        ResolvedPlace(
                            fips=loc.fips,
                            name=loc.name,
                            county=loc.county,
                            matched_text=needle.strip(),
                        ),
                    )
                )
                break

    places = [place for _, place in sorted(candidates, key=lambda p: p[0])]
    return places, _clarification(query, locations, consumed)


def _clarification(query: str, locations: list[_Place], consumed: list[tuple[int, int]]) -> dict | None:
    groups = defaultdict(list)
    for place in locations:
        basename = place.name.removesuffix(f" ({place.county} County)")
        if basename != place.name:
            groups[basename].append(place.name)

    options = []
    for basename, names in groups.items():
        if len(names) < 2:
            continue
        words = map(re.escape, _normalize(basename).split())
        pattern = r"\b" + r"[^a-z0-9]+".join(words) + r"\b"
        for mention in re.finditer(pattern, query, re.IGNORECASE):
            preceding = _normalize(query[: mention.start()])
            start = len(preceding) + bool(preceding)
            end = start + len(_normalize(basename)) + 1
            if not any(start < c_end and end > c_start for c_start, c_end in consumed):
                options.append((mention.start(), mention.end(), basename, names))

    if not options:
        return None
    start, end, basename, names = min(options, key=lambda item: item[0])
    return {
        "prompt": f"Which {basename} did you mean? Choose its county.",
        "choices": [
            {"label": name, "question": f"{query[:start]}{name}{query[end:]}"} for name in sorted(names)
        ],
    }


def known_place_names(db: Session) -> list[str]:
    return sorted(place.name for place in _places_cache.get(db))


def strip_places(query: str, places: list[ResolvedPlace]) -> str:
    """Remove matched municipality names from the query text.

    Metric keywords are matched as substrings, and New Jersey place names
    collide with them: "Trenton" contains "rent", so "compare Princeton and
    Trenton" would detect a median_rent request that the user never made.
    Place resolution has already consumed those spans, so removing them before
    metric detection eliminates the collision entirely.
    """
    cleaned = _normalize(query)
    for place in places:
        cleaned = re.sub(rf"\b{re.escape(_normalize(place.matched_text))}\b", " ", cleaned)
    return cleaned
