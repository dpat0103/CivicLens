from app.series import build_series, headline_changes


def series(points, key="population", unit="count"):
    return build_series(points, "population", key, key.title(), unit, "test")


class TestBuildSeries:
    def test_latest_value_and_changes(self):
        s = series([(2019, 100.0), (2020, 110.0), (2021, 120.0), (2022, 125.0), (2023, 150.0)])
        assert s["latest_value"] == 150.0
        assert s["latest_period"] == 2023
        assert s["change_1y_pct"] == 20.0
        assert s["change_3y_pct"] == 36.36
        assert s["baseline_3y_period"] == 2020
        assert s["change_5y_pct"] is None

    def test_rows_in_any_order(self):
        s = series([(2023, 150.0), (2019, 100.0), (2021, 120.0)])
        assert [p["period"] for p in s["history"]] == [2019, 2021, 2023]
        assert s["latest_value"] == 150.0

    def test_missing_baseline_falls_back_to_earlier_year_never_later(self):
        # 2020 is missing. A three-year change must use 2019, which keeps the
        # window at least three years, not 2021, which would shorten it.
        s = series([(2019, 100.0), (2021, 120.0), (2022, 125.0), (2023, 130.0)])
        assert s["baseline_3y_period"] == 2019
        assert s["change_3y_pct"] == 30.0

    def test_no_earlier_observation_means_no_change(self):
        s = series([(2022, 100.0), (2023, 110.0)])
        assert s["change_3y_pct"] is None
        assert s["baseline_3y_period"] is None

    def test_zero_baseline_is_undefined_not_zero(self):
        s = series([(2020, 0.0), (2023, 10.0)])
        assert s["change_3y_pct"] is None

    def test_negative_baseline_uses_absolute_value(self):
        s = series([(2020, -50.0), (2023, -25.0)])
        assert s["change_3y_pct"] == 50.0


def test_headline_changes_ranked_by_magnitude_either_direction():
    data = {
        "a": series([(2020, 100.0), (2023, 105.0)], key="a"),
        "b": series([(2020, 100.0), (2023, 60.0)], key="b"),
        "c": series([(2020, 100.0), (2023, 120.0)], key="c"),
        "d": series([(2023, 100.0)], key="d"),
    }
    changes = headline_changes(data, top_n=2)
    assert [c["metric_key"] for c in changes] == ["b", "c"]
    assert changes[0]["baseline_period"] == 2020


def test_no_change_is_computed_from_or_to_a_census_cap():
    s = series([(2019, 3200.0), (2024, 3501.0)], key="median_rent", unit="$")
    assert s["latest_capped"] == "above"
    assert s["history"][-1]["capped"] == "above"
    assert (s["change_5y_pct"], s["baseline_5y_period"]) == (None, 2019)
    s = series([(2019, 99.0), (2024, 850.0)], key="median_rent", unit="$")
    assert s["history"][0]["capped"] == "below"
    assert s["change_5y_pct"] is None


def test_caps_only_apply_to_their_own_indicator():
    s = series([(2019, 3000.0), (2024, 3501.0)], key="average_property_tax", unit="$")
    assert s["latest_capped"] is None
    assert s["change_5y_pct"] == 16.7
