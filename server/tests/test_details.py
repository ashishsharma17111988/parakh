import asyncio
import json

import pytest

from parakh.details import DetailsError, draft_details
from parakh.fake import ScriptedLlm, call_tool

PROFILE = {
    "resumeText": "Asha Rao\nasha@example.com\nBackend engineer at Globex, building Node.js services.",
    "skills": ["Node.js"],
}
DONE = {"role": "assistant", "content": "Done."}


def draft(*replies, profile=PROFILE):
    llm = ScriptedLlm([call_tool("get_my_profile", {}), *replies, DONE])
    return asyncio.run(draft_details(profile=profile, llm=llm)), llm


def last_result(llm):
    return json.loads(llm.calls[-1][-1]["content"])


def test_keeps_what_the_profile_states_over_several_model_calls():
    found, llm = draft(
        call_tool("save_detail", {"field": "email", "value": "asha@example.com"}),
        call_tool(
            "save_answer",
            {"question": "Tell us about yourself", "answer": "I am a backend engineer who builds Node.js services."},
        ),
    )
    assert found["details"] == {"email": "asha@example.com"}
    assert list(found["answers"]) == ["Tell us about yourself"]
    assert len(llm.calls) == 4


@pytest.mark.parametrize(
    "reply",
    [
        call_tool("save_detail", {"field": "city", "value": "Mumbai"}),
        call_tool(
            "save_answer", {"question": "Why should we hire you?", "answer": "I have led 40 engineers for many years."}
        ),
        call_tool("save_detail", {"field": "expectedSalary", "value": "asha@example.com"}),
    ],
)
def test_refuses_what_the_profile_does_not_support(reply):
    with pytest.raises(DetailsError):
        draft(reply)


def college(**values):
    return call_tool(
        "save_education", {name: values.get(name, "") for name in ["school", "degree", "field", "from", "to", "gpa"]}
    )


def test_keeps_each_college_the_profile_states():
    profile = {"resumeText": "M.S. in Computer Science, University of South Florida, Aug 2013 to May 2015"}
    stated = college(school="University of South Florida", degree="M.S.", field="Computer Science", to="05/2015")
    found, llm = draft(stated, stated, college(school="MIT"), college(), profile=profile)
    assert found["education"] == [
        {"school": "University of South Florida", "degree": "M.S.", "field": "Computer Science"} | {"to": "05/2015"}
    ]
    assert "school" in last_result(llm)["error"]


def test_needs_a_resume():
    with pytest.raises(DetailsError, match="resume"):
        asyncio.run(draft_details(profile={}, llm=ScriptedLlm([])))


def test_refining_sends_the_current_answers_and_keeps_their_numbers():
    llm = ScriptedLlm(
        [
            call_tool("get_my_profile", {}),
            call_tool(
                "save_answer",
                {"question": "Why should we hire you?", "answer": "I have run Node.js services for 7 years."},
            ),
            DONE,
        ]
    )
    current = {"Why should we hire you?": "7 years of Node.js", "Not a question": "ignored"}
    found = asyncio.run(draft_details(profile=PROFILE, llm=llm, answers=current))
    assert "7 years" in found["answers"]["Why should we hire you?"]
    request = llm.calls[0][1]["content"]
    assert "7 years of Node.js" in request and "ignored" not in request


def job(**values):
    names = ["company", "title", "location", "from", "to", "description"]
    return call_tool("save_experience", {name: values.get(name, "") for name in names})


def test_keeps_each_job_and_two_roles_at_one_company():
    profile = {"resumeText": "Lead at Acme, 2021 to Present. Engineer at Acme, 2018 to 2021, ran 3 services."}
    lead = job(company="Acme", title="Lead", to="Present")
    engineer = job(company="Acme", title="Engineer", description="Ran 3 services.")
    wrong = job(company="Acme", title="Engineer", description="Ran 9 services.")
    found, llm = draft(lead, lead, engineer, wrong, profile=profile)
    assert [one["title"] for one in found["experience"]] == ["Lead", "Engineer"]
    assert "description" in last_result(llm)["error"]
