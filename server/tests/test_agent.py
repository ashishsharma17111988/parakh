import asyncio
import json
from itertools import pairwise

from parakh.agent import MAX_TOOL_CALLS_PER_STEP
from parakh.config import Settings
from parakh.debug import main
from parakh.details import FIELDS, QUESTIONS
from parakh.fake import SAMPLE_PAGE, SAMPLE_PROFILE, SAMPLE_SCORE, ScriptedLlm, call_tool, sample_replies
from parakh.registry import Registry
from parakh.review import run_review
from parakh.tools import RunState, create_tools


def review(replies, **changes):
    llm, events = ScriptedLlm(replies), []
    result = asyncio.run(
        run_review(page=SAMPLE_PAGE, profile=changes.get("profile", SAMPLE_PROFILE), llm=llm, on_step=events.append)
    )
    return llm, result, events


def results_of(events):
    return {event["name"]: event["result"] for event in events if event["type"] == "tool_result"}


def test_every_model_call_carries_the_whole_history():
    llm, result, _ = review(sample_replies())
    assert [len(call) for call in llm.calls] == [2, 4, 6, 8, 10, 12]
    for earlier, later in pairwise(llm.calls):
        assert later[: len(earlier)] == earlier
    assert result["status"] == "done"


def test_the_score_comes_from_code_not_the_model():
    _, result, events = review(sample_replies())
    assert result["match"] == {"score": SAMPLE_SCORE, "matched": 1, "missing": 2}
    data = results_of(events)["match_skills"]["data"]
    assert data["unverified"][0]["skill"] == "Rust"
    assert data["posting"] == {"title": "Senior Backend Engineer", "company": "Acme"}
    checks = results_of(events)["check_dealbreakers"]["data"]["results"]
    assert [item["status"] for item in checks] == ["pass", "fail"]


def test_bad_tool_calls_come_back_as_errors_the_model_can_read():
    replies = [
        call_tool("delete_everything", {}),
        call_tool("match_skills", {"skills": []}),
        call_tool("check_dealbreakers", {}),
        {"role": "assistant", "content": "done"},
    ]
    llm, result, _ = review(replies)
    errors = [json.loads(message["content"])["error"] for message in llm.calls[-1] if message["role"] == "tool"]
    assert "Unknown tool" in errors[0]
    assert "Invalid arguments" in errors[1]
    assert "at least one" in errors[2]
    assert result["status"] == "done"


def test_every_tool_asks_for_the_reason_first():
    tools = Registry(create_tools(page={}, profile=None, now=None, state=RunState())).descriptors()
    for tool in tools:
        parameters = tool["function"]["parameters"]
        assert next(iter(parameters["properties"])) == parameters["required"][0] == "reason"


def test_the_reason_is_shown_and_sent_back_but_never_reaches_the_tool():
    llm, _, events = review(
        [call_tool("get_job_page", {}, "To read the job."), {"role": "assistant", "content": "done"}]
    )
    call = next(event for event in events if event["type"] == "tool_call")
    assert json.loads(call["arguments"]) == {"reason": "To read the job."}
    assert results_of(events)["get_job_page"]["ok"]  # its own schema allows no arguments
    assert "To read the job." in json.dumps(llm.calls[-1])


def test_too_many_tool_calls_at_once_are_refused_one_by_one():
    call = call_tool("get_job_page", {})["tool_calls"][0]
    calls = [{**call, "id": f"c{index}"} for index in range(MAX_TOOL_CALLS_PER_STEP + 1)]
    llm, _, _ = review([{"role": "assistant", "tool_calls": calls}, {"role": "assistant", "content": "done"}])
    results = [json.loads(message["content"]) for message in llm.calls[-1] if message["role"] == "tool"]
    assert [result["ok"] for result in results] == [True] * MAX_TOOL_CALLS_PER_STEP + [False]


def test_a_review_stops_after_ten_calls_unless_told_otherwise():
    llm, result, _ = review([call_tool("get_job_page", {})] * 20)
    assert result["status"] == "step_limit"
    assert len(llm.calls) == 10


def test_experience_merges_overlaps_and_a_missing_profile_is_explained():
    roles = {"roles": [{"start": "2018-01", "end": "2019-12"}, {"start": "2019-06", "end": "2020-12"}]}
    replies = [
        call_tool("calculate_experience", roles),
        call_tool("get_my_profile", {}),
        {"role": "assistant", "content": "done"},
    ]
    _, _, events = review(replies, profile={})
    assert results_of(events)["calculate_experience"]["data"]["years"] == 3
    assert "settings" in results_of(events)["get_my_profile"]["error"]


def test_the_debug_runner_prints_each_call(capsys):
    assert asyncio.run(main(["--fake"], Settings())) == 0
    out = capsys.readouterr().out
    assert "Model call 6: sending 12 messages" in out
    assert f"popup would show): {SAMPLE_SCORE}" in out


def test_each_model_and_tool_call_says_how_long_it_took():
    ticks = iter(range(100))
    events = []
    asyncio.run(
        run_review(
            page=SAMPLE_PAGE,
            profile=SAMPLE_PROFILE,
            llm=ScriptedLlm(sample_replies()),
            on_step=events.append,
            timer=lambda: next(ticks) * 0.25,
        )
    )
    timed = [event for event in events if event["type"] in ("model", "tool_result")]
    assert timed and all(event["ms"] == 250 for event in timed)


def test_tools_asked_for_together_give_the_same_rating_in_three_calls():
    page, profile, match, experience, dealbreakers, answer = sample_replies()

    def together(*replies):
        return {**page, "tool_calls": [call for reply in replies for call in reply["tool_calls"]]}

    llm, result, events = review([together(page, profile), together(match, experience, dealbreakers), answer])
    assert len(llm.calls) == 3
    assert result["match"]["score"] == SAMPLE_SCORE
    # The experience check needs the years that the call before it in the same reply worked out.
    checks = results_of(events)["check_dealbreakers"]["data"]["results"]
    assert [item["status"] for item in checks] == ["pass", "fail"]


def test_every_detail_and_answer_fits_in_one_reply():
    assert len(FIELDS) + len(QUESTIONS) <= MAX_TOOL_CALLS_PER_STEP
