"""
Municipality resolution.

Turning "how's Jersey City doing" into a FIPS code before retrieval runs is
what makes the metadata filter possible. Matching is longest-name-first
because New Jersey place names collide by substring: "Union City" contains
"Union", and matching greedily left to right would resolve the wrong place.
"""

from __future__ import annotations

import re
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
    haystack = f" {_normalize(query)} "

    candidates: list[tuple[int, ResolvedPlace]] = []
    consumed: list[tuple[int, int]] = []

    for loc in _places_cache.get(db):
        needle = loc.needle
        # Check every occurrence, not just the first: in "Union City and
        # Union" the first " union " sits inside the longer name already
        # matched, and the standalone mention comes later.
        start = haystack.find(needle)
        while start != -1:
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
                            matched_text=loc.name,
                        ),
                    )
                )
                break
            start = haystack.find(needle, start + 1)

    return [place for _, place in sorted(candidates, key=lambda p: p[0])]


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
        cleaned = cleaned.replace(_normalize(place.name), " ")
    return cleaned
