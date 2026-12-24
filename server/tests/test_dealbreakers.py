"""Each hard requirement against the saved preferences."""

import pytest
from test_tools import PROFILE, tools

PAGE = "Hybrid role in Pune. We need 5+ years of experience. Notice period of 30 days at most."
SAVED = {"locations": ["Pune"], "workModes": ["remote"], "noticePeriodDays": 60}
PLACE = {"places": ["Pune"], "evidence": "Hybrid role in Pune"}
MODE = {"mode": "hybrid", "evidence": "Hybrid role in Pune"}
NOTICE = {"maxDays": 30, "evidence": "Notice period of 30 days"}
YEARS = {"minYears": 5, "evidence": "We need 5+ years"}


def status_of(name, asked, years=None, **preferences):
    profile = {**PROFILE, "preferences": preferences}
    data = tools(profile, PAGE, years)["check_dealbreakers"]({name: asked})["data"]
    assert data["allClear"] == (data["results"][0]["status"] != "fail")
    return data["results"][0]["status"]


@pytest.mark.parametrize(
    ("name", "asked", "preferences", "expected"),
    [
        ("location", PLACE, SAVED, "pass"),
        ("location", PLACE, {"locations": ["Mumbai"]}, "fail"),
        ("location", PLACE, {}, "unknown"),
        ("workMode", MODE, SAVED, "fail"),
        ("workMode", MODE, {"workModes": ["hybrid"]}, "pass"),
        ("noticePeriod", NOTICE, SAVED, "fail"),
        ("noticePeriod", NOTICE, {"noticePeriodDays": 30}, "pass"),
        ("noticePeriod", NOTICE, {}, "unknown"),
    ],
)
def test_a_requirement_is_compared_with_the_saved_preference(name, asked, preferences, expected):
    assert status_of(name, asked, **preferences) == expected


@pytest.mark.parametrize(("years", "expected"), [(5, "pass"), (4.9, "fail")])
def test_years_are_compared_with_the_calculated_experience(years, expected):
    assert status_of("experience", YEARS, years=years) == expected


def test_it_needs_the_job_text_and_a_profile_first():
    assert "get_job_page" in tools(page=None)["check_dealbreakers"]({"workMode": MODE})["error"]
    assert "settings" in tools(profile={}, page=PAGE)["check_dealbreakers"]({"workMode": MODE})["error"]
