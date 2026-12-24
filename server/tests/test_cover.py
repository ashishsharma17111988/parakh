import asyncio

import pytest

from parakh.cover import CoverNoteError, cover_note
from parakh.fake import ScriptedLlm, call_tool

RESUME = "Backend engineer at Globex for 6 years, building Node.js services."


def draft(note, title="Kubernetes Engineer", company="Acme"):
    llm = ScriptedLlm([call_tool("cover_note", {"note": note})])
    return asyncio.run(cover_note(title=title, company=company, resume=RESUME, missing=["kubernetes"], llm=llm))


def test_a_note_from_the_resume_is_returned():
    assert draft("I have built Node.js services for 6 years.")["note"].startswith("I have")


def test_the_job_title_may_name_a_missing_skill():
    assert draft("I am applying for the Kubernetes Engineer role at Acme.")


@pytest.mark.parametrize("note, words", [("I run Kubernetes daily.", "claimed kubernetes"), ("I led 40 people.", "added a number"), ("", "empty or too long")])
def test_a_note_that_invents_is_dropped(note, words):
    with pytest.raises(CoverNoteError, match=words):
        draft(note)


def test_a_reply_without_the_tool_call_is_an_error():
    llm = ScriptedLlm([{"role": "assistant", "content": "Sure"}])
    with pytest.raises(CoverNoteError, match="did not return"):
        asyncio.run(cover_note(title="", company="", resume=RESUME, missing=[], llm=llm))
