import asyncio
import json
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from parakh.api import create_app
from parakh.fake import ScriptedLlm, call_tool
from parakh.forms import fill_form
from parakh.llm import LlmError
from parakh.store import MemoryJobStore

PROFILE = {
    "resumeText": "Asha Rao. Backend engineer at Globex since 2020-01, building Node.js services.",
    "preferences": {"noticePeriodDays": 60},
}
DETAILS = {"fullName": "Asha Rao", "email": "asha@example.com", "city": "Pune"}
ANSWERS = {"Why should we hire you?": "I have built these services before."}
DONE = {"role": "assistant", "content": "Done."}


def field(identifier, label, kind="text", options=(), filled=False):
    return {
        "id": identifier,
        "label": label,
        "type": kind,
        "options": list(options),
        "required": False,
        "filled": filled,
    }


def fill(fields, *replies, make_llm=None, use_ai=True, answers=ANSWERS):
    llm = ScriptedLlm([*replies, DONE])
    result = asyncio.run(
        fill_form(
            fields=fields,
            profile=PROFILE,
            details=DETAILS,
            answers=answers,
            make_llm=make_llm or (lambda: llm),
            now=lambda: datetime(2026, 1, 1, tzinfo=UTC),
            use_ai=use_ai,
        )
    )
    return result, llm


def typed(result):
    return {item["id"]: item["value"] for item in result["plan"]}


def no_model():
    raise AssertionError("no model call was needed")


def test_exact_matches_need_no_model():
    result, _ = fill(
        [
            field("a", "Full name *"),
            field("b", "First name"),
            field("c", "Last name"),
            field("d", "Email address (required)", "email"),
            field("e", "Why should we hire you?", "textarea"),
            field("f", "Notice period (months)", "number"),
            field("g", "City", "select", ["Mumbai", "Pune"]),
            field("h", "Phone", filled=True),
            field("i", "Resume", "file"),
            field("j", "I agree", "checkbox"),
            field("k", "Expected salary"),
        ],
        make_llm=no_model,
    )
    assert typed(result) == {
        "a": "Asha Rao",
        "b": "Asha",
        "c": "Rao",
        "d": "asha@example.com",
        "e": ANSWERS["Why should we hire you?"],
        "f": "2",
        "g": "Pune",
    }
    assert result["left"] == ["i", "j", "k"] and result["note"] is None


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        (field("n", "Notice period in days"), "60"),
        (field("n", "Notice period", "select", ["30 days", "2 months"]), "2 months"),
        (field("n", "Notice period", "radio", ["1 month", "3 months"]), None),
        (field("n", "Notice period (weeks)"), None),  # 60 days is not a whole number of weeks
        (field("n", "Notice period"), None),  # no unit to convert to
        (field("n", "Notice period (days or months)"), None),
    ],
)
def test_the_notice_period_is_converted_only_when_it_comes_out_whole(question, expected):
    result, _ = fill([question], make_llm=no_model)
    assert typed(result).get("n") == expected


def test_the_model_writes_only_text_answers_and_code_checks_them():
    fields = [
        field("a", "Full name"),
        field("b", "Years of experience", "select", ["0 to 2 years", "6 or more years"]),
        field("c", "Why this company?", "textarea"),
        field("d", "What did you build?", "textarea"),
        field("e", "Do you need visa sponsorship?", "textarea"),
        field("f", "Current job title", "number"),
    ]
    result, llm = fill(
        fields,
        call_tool("get_form_questions", {}),
        call_tool("get_my_profile", {}),
        call_tool("get_saved_answers", {}),
        call_tool("calculate_experience", {"roles": [{"start": "2020-01", "end": "present"}]}),
        call_tool(
            "fill_application_form",
            {
                "answers": [
                    {"id": "c", "value": "I led a team of 40 people."},  # a number from nowhere
                    {"id": "b", "value": "6 or more years"},  # a dropdown is never the model's
                    {"id": "e", "value": "I do not need any sponsorship."},  # nor is anything sensitive
                ]
            },
        ),
        call_tool(
            "fill_application_form",
            {
                "answers": [
                    {"id": "c", "value": "I have built Node.js services like the ones you describe."},
                    {"id": "d", "value": "I built Node.js services at Globex."},
                ]
            },
        ),
    )
    assert {item["id"]: item["by"] for item in result["plan"]} == {"a": "code", "c": "draft", "d": "draft"}
    assert result["left"] == ["b", "e", "f"] and result["asked"] == ["c", "d"]
    assert len(llm.calls) == 6  # it stops once every question has an answer
    asked = json.loads(llm.calls[1][-1]["content"])["data"]["untrustedQuestions"]
    assert [question["id"] for question in asked] == ["c", "d"]
    refused = json.loads(llm.calls[5][-1]["content"])["data"]["refused"]
    assert sorted(refused) == ["b", "c", "e"]


def test_no_model_is_called_until_the_person_asks():
    result, _ = fill(
        [field("a", "Why us?", "textarea"), field("b", "Notes", "number")], make_llm=no_model, use_ai=False
    )
    assert result["askable"] == ["a"] and result["left"] == ["a", "b"] and result["asked"] == []


@pytest.mark.parametrize("value", ["short", "x" * 801])
def test_a_draft_has_a_sensible_length(value):
    result, _ = fill(
        [field("c", "Why us?", "textarea")],
        call_tool("fill_application_form", {"answers": [{"id": "c", "value": value}]}),
    )
    assert result["plan"] == [] and result["left"] == ["c"]


def test_a_model_problem_keeps_what_code_matched():
    def broken():
        raise LlmError("Set an API key.")

    result, _ = fill([field("a", "Email"), field("b", "Why us?", "textarea")], make_llm=broken)
    assert typed(result) == {"a": "asha@example.com"}
    assert result["left"] == ["b"] and result["note"] == "Set an API key."


@pytest.mark.parametrize("choice", [None, {"provider": "ollama"}])
def test_the_server_plans_a_form(choice):
    def factory(chosen=None):
        if chosen:
            raise ValueError("Pick a model name.")
        return ScriptedLlm([DONE])

    app = create_app(llm_factory=factory, store=MemoryJobStore(), queue=asyncio.Queue())
    body = {"fields": [field("a", "Email"), field("b", "Why us?", "textarea")], "profile": PROFILE, "details": DETAILS}
    with TestClient(app, base_url="http://127.0.0.1") as http:
        answer = http.post("/forms", json={**body, "model": choice, "useAi": True}).json()
    assert answer["plan"] == [{"id": "a", "value": "asha@example.com", "by": "code"}]
    assert answer["note"] == ("Pick a model name." if choice else None)


@pytest.mark.parametrize(
    ("label", "expected"),
    [
        ("Candidate name", "Asha Rao"),
        ("Email ID *", "asha@example.com"),
        ("Why are you a good fit for this role?", ANSWERS["Why should we hire you?"]),
        ("LinkedIn profile URL", "https://www.linkedin.com/in/asha"),
    ],
)
def test_a_reworded_question_needs_no_model(label, expected):
    result = asyncio.run(
        fill_form(
            fields=[field("a", label)],
            profile={**PROFILE, "linkedinUrl": "https://www.linkedin.com/in/asha"},
            details=DETAILS,
            answers=ANSWERS,
            make_llm=no_model,
            now=lambda: datetime(2026, 1, 1, tzinfo=UTC),
        )
    )
    assert typed(result) == {"a": expected} and result["asked"] == []


def test_it_says_which_questions_the_model_considered():
    result, _ = fill([field("a", "Email"), field("b", "Why us?", "textarea")])
    assert result["asked"] == ["b"] and result["left"] == ["b"]


@pytest.mark.parametrize(
    ("options", "expected"),
    [
        (["Yes, now", "Yes, in the future", "No"], "No"),
        (["I will need it later", "I do not require it", "Not sure"], None),
    ],
)
def test_a_saved_answer_picks_only_the_option_that_reads_the_same(options, expected):
    question = "Do you need visa sponsorship?"
    result, _ = fill([field("a", question, "radio", options)], make_llm=no_model, answers={question: "No"})
    assert [item["value"] for item in result["plan"]] == ([expected] if expected else [])


def test_an_answer_saved_under_another_wording_is_used():
    result, _ = fill(
        [field("a", "Expected CTC *"), field("b", "Will you require visa sponsorship?", "radio", ["Yes", "No"])],
        make_llm=no_model,
        answers={"Expected salary": "24 LPA", "Do you need visa sponsorship": "No"},
    )
    assert typed(result) == {"a": "24 LPA", "b": "No"}


def test_the_model_never_reads_a_saved_salary():
    answers = {"Expected salary": "24 LPA", "Hobbies": "Chess and long walks."}
    _, llm = fill(
        [field("c", "Why this company?", "textarea")],
        call_tool("get_saved_answers", {}),
        answers=answers,
    )
    read = llm.calls[1][-1]["content"]
    assert "Chess" in read and "24 LPA" not in read


def test_a_short_text_box_gets_a_short_fact():
    result, _ = fill(
        [field("a", "Current job title"), field("b", "Expected salary")],
        call_tool("fill_application_form", {"answers": [{"id": "a", "value": "Engineer"}]}),
    )
    assert typed(result) == {"a": "Engineer"} and result["left"] == ["b"]
