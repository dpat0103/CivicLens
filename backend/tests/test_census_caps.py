from app.census_caps import bound, capped
from app.rag.corpus import _fmt


def test_codes_mark_the_side_of_the_cap():
    assert capped("median_rent", 3501) == "above"
    assert capped("median_rent", 99) == "below"
    assert capped("median_rent", 3500) is None
    assert capped("rent_burden_pct", 51.0) == "above"
    assert capped("median_household_income", 250001) == "above"
    assert capped("population", 3501) is None
    assert capped("median_rent", None) is None


def test_bound_is_the_published_limit():
    assert bound(3501, "above") == 3500
    assert bound(2000001, "above") == 2000000
    assert bound(99, "below") == 100
    assert bound(9.0, "below") == 10.0


def test_ask_states_capped_values_as_a_range():
    assert _fmt(3501, "$", "median_rent") == "$3,500 or more"
    assert _fmt(99, "$", "median_rent") == "less than $100"
    assert _fmt(51.0, "%", "rent_burden_pct") == "50.0% or more"
    assert _fmt(3501, "$") == "$3,501"
