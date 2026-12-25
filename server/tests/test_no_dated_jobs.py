from datetime import datetime

from parakh.tools.experience import calculate_experience_tool


class State:
    experience_years = None


def test_no_dated_jobs_is_not_an_error_and_leaves_experience_unknown():
    state = State()
    _, _, parameters, run = calculate_experience_tool(lambda: datetime(2026, 1, 1), state)
    result = run({"roles": []})
    assert result["ok"]
    assert result["data"]["years"] is None
    assert state.experience_years is None
    assert "minItems" not in parameters["properties"]["roles"]
