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


def test_needs_a_resume():
    with pytest.raises(DetailsError, match="resume"):
        asyncio.run(draft_details(profile={}, llm=ScriptedLlm([])))
