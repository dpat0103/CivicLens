"""
Turns stored observations into comparable series.

  build_series       (period, value) pairs -> latest value, 1/3/5-year
                     percent change, and the baseline period each change
                     was measured from.
  headline_changes   the largest three-year moves across a town's series.

Census medians outside the ACS table range are published as a capped code
(see census_caps). A change from or to one is unknown, so none is computed.

CivicLens used to fold six of these series into a 0-100 composite. The
composite hid which indicator moved and rested on weights that were a
judgement rather than a finding, so the site now shows the series
themselves with their reporting periods.
"""

from .census_caps import capped


def _pct_change(old: float, new: float) -> float | None:
    """None when the baseline is zero or missing: percent change from zero is
    undefined, and returning 0 would assert no movement rather than no basis
    for comparison."""
    if old in (None, 0):
        return None
    return round(((new - old) / abs(old)) * 100, 2)


def build_series(
    rows: list, category: str, metric_key: str, label: str, unit: str | None, source: str | None
) -> dict:
    """Build one metric's series. `rows` is (period, value) pairs, any order."""
    rows = sorted(rows, key=lambda r: r[0])
    history = [{"period": p, "value": v, "capped": capped(metric_key, v)} for p, v in rows]
    latest_period, latest_value = rows[-1]

    by_period = {p: v for p, v in rows}

    def change_over(years: int):
        """Percent change over `years`, with a fallback for missing vintages.

        Returns (pct_change, baseline_period). ACS suppresses estimates for
        small municipalities, so the exact baseline year is often absent. The
        fallback takes the nearest observation at or before the target, never
        after: falling forward would shorten the measurement window, making a
        "three year change" silently a two year one.

        baseline_period is returned so callers can label the real window
        rather than the requested one.
        """
        target = latest_period - years
        # Nearest observation at or before the target year. Going earlier
        # rather than later keeps the window at least as long as requested,
        # so a 3-year change is never secretly a 2-year change.
        candidates = [p for p in by_period if p <= target]
        if not candidates:
            return None, None
        baseline_period = target if target in by_period else max(candidates)
        baseline = by_period[baseline_period]
        if capped(metric_key, baseline) or capped(metric_key, latest_value):
            return None, baseline_period
        return _pct_change(baseline, latest_value), baseline_period

    change_1y, baseline_1y = change_over(1)
    change_3y, baseline_3y = change_over(3)
    change_5y, baseline_5y = change_over(5)

    return {
        "category": category,
        "metric_key": metric_key,
        "label": label,
        "unit": unit,
        "latest_value": latest_value,
        "latest_period": latest_period,
        "latest_capped": capped(metric_key, latest_value),
        "change_1y_pct": change_1y,
        "change_3y_pct": change_3y,
        "change_5y_pct": change_5y,
        "baseline_1y_period": baseline_1y,
        "baseline_3y_period": baseline_3y,
        "baseline_5y_period": baseline_5y,
        "history": history,
        "source": source,
    }


def headline_changes(series_by_key: dict, top_n: int = 5) -> list[dict]:
    """Largest three-year moves across all indicators.

    Returns structured records, not rendered strings. Whether a move is good
    news depends on the indicator -- a falling poverty rate is favourable, a
    falling population is not -- and that judgement belongs in the
    presentation layer, which already knows which indicators are inverted.
    """
    candidates = []
    for series in series_by_key.values():
        pct = series.get("change_3y_pct")
        if pct is None:
            continue
        candidates.append(
            (
                abs(pct),
                {
                    "metric_key": series["metric_key"],
                    "label": series["label"],
                    "change_3y_pct": pct,
                    "baseline_period": series.get("baseline_3y_period"),
                    "latest_period": series.get("latest_period"),
                },
            )
        )

    candidates.sort(key=lambda c: c[0], reverse=True)
    return [record for _, record in candidates[:top_n]]
