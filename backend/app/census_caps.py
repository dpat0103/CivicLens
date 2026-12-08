"""Census medians published at the edge of their table range.

ACS tables stop at a fixed range. A median beyond it is published as a code
one step past the limit: $3,501 means "$3,500 or more", $99 means "less than
$100". The true value is unknown, so a capped figure is shown with its bound,
excluded from percent changes, and ranked as tied with every other capped
town. The codes are the same in every vintage CivicLens loads (2019-2024).
"""

from typing import Literal

Capped = Literal["above", "below"]

# metric_key -> (bottom code, top code). A code of None means ACS has no
# bound on that side for the table.
CODES: dict[str, tuple[float | None, float | None]] = {
    "median_rent": (99, 3501),  # B25064: "$100-" and "$3,500+"
    "median_home_value": (9999, 2000001),  # B25077: "$10,000-" and "$2,000,000+"
    "median_household_income": (2499, 250001),  # B19013: "$2,500-" and "$250,000+"
    "rent_burden_pct": (9.0, 51.0),  # B25071: "10.0-" and "50.0+"
}


def capped(metric_key: str, value: float | None) -> Capped | None:
    """'above' when the true value is at or above the published bound, 'below' when under it."""
    low, high = CODES.get(metric_key, (None, None))
    if value is None:
        return None
    if high is not None and value == high:
        return "above"
    if low is not None and value == low:
        return "below"
    return None


def bound(value: float, side: Capped) -> float:
    """The published bound a code stands for: 3,501 -> 3,500 and 99 -> 100."""
    return value - 1 if side == "above" else value + 1
