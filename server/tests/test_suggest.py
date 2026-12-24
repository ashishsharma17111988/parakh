import asyncio
import json

import pytest

from parakh.fake import ScriptedLlm, call_tool
from parakh.suggest import SuggestionError, suggest_line

DONE = "Ran our payment service on Kubernetes at Globex"


def draft(line, employer="Globex", done=DONE):
    llm = ScriptedLlm([call_tool("resume_line", {"line": line, "employer": employer})])
    return asyncio.run(suggest_line(skill="kubernetes", done=done, llm=llm)), llm


def test_sends_only_the_skill_and_what_the_user_did():
    result, llm = draft("Deployed and ran the payment service on Kubernetes.")
    assert result["line"].startswith("Deployed")
    assert result["place"] == 'Add it under your Globex role. Use the word "kubernetes", as the job does.'
    assert json.loads(llm.calls[0][-1]["content"]) == {"skill": "kubernetes", "whatIDid": DONE}


def test_an_employer_the_user_did_not_name_is_not_used():
    result, _ = draft("Ran services on Kubernetes.", employer="Initech")
    assert "the role where you did this" in result["place"]


@pytest.mark.parametrize(
    ("line", "words"),
    [
        ("Ran the payment service.", "did not mention"),
        ("Ran 40 services on Kubernetes.", "added a number"),
        ("", "empty or too long"),
    ],
)
def test_a_draft_that_invents_or_misses_is_dropped(line, words):
    with pytest.raises(SuggestionError, match=words):
        draft(line)


def test_a_reply_without_the_tool_call_is_an_error():
    llm = ScriptedLlm([{"role": "assistant", "content": "Sure"}])
    with pytest.raises(SuggestionError, match="did not return"):
        asyncio.run(suggest_line(skill="kubernetes", done=DONE, llm=llm))
