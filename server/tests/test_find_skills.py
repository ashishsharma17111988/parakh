import asyncio

import pytest
from fastapi.testclient import TestClient

from parakh.api import create_app
from parakh.fake import ScriptedLlm, call_tool
from parakh.find_skills import SkillsError, find_skills

PROFILE = {"resumeText": "Backend engineer. Node.js, PostgreSQL and RAG pipelines.", "skills": ["SQL"]}
READ = call_tool("get_my_profile", {})


def run(*replies, profile=PROFILE):
    llm = ScriptedLlm([READ, *replies])
    return asyncio.run(find_skills(profile=profile, llm=llm)), llm


def test_keeps_only_written_skills_and_stops_after_two_model_calls():
    found, llm = run(call_tool("save_skills", {"skills": ["Node.js", "RAG", "rag", "Kubernetes"]}))
    assert found == {"skills": ["Node.js", "RAG"]}
    assert len(llm.calls) == 2


def test_the_model_can_try_again_when_nothing_was_written():
    found, llm = run(
        call_tool("save_skills", {"skills": ["Cobol"]}),
        call_tool("save_skills", {"skills": ["PostgreSQL"]}),
    )
    assert found == {"skills": ["PostgreSQL"]}
    assert len(llm.calls) == 3


def test_says_why_there_is_nothing():
    with pytest.raises(SkillsError, match="resume"):
        run(profile={"skills": ["SQL"]})
    with pytest.raises(SkillsError, match="tool calling"):
        run({"role": "assistant", "content": "Here are some skills."})
    with pytest.raises(SkillsError, match="could not be found in your resume"):
        run(call_tool("save_skills", {"skills": ["Cobol"]}), {"role": "assistant", "content": "Done."})


# A model that is shown the saved skills may say they are all listed and save nothing.
def test_the_model_reads_the_resume_without_the_saved_skills():
    _, llm = run(
        call_tool("save_skills", {"skills": ["RAG"]}),
        profile={**PROFILE, "skills": ["My own skill"]},
    )
    seen = str(llm.calls[1])
    assert "RAG pipelines" in seen
    assert "My own skill" not in seen


def test_a_long_resume_does_not_get_the_whole_list_refused():
    names = [f"Tool{n}" for n in range(90)]
    profile = {"resumeText": ", ".join(names)}
    found, llm = run(
        call_tool("save_skills", {"skills": [*names, "x" * 80, " "]}),
        profile=profile,
    )
    assert found == {"skills": names}
    assert len(llm.calls) == 2


def test_the_api_answers_and_explains_a_failure():
    replies = [READ, call_tool("save_skills", {"skills": ["Node.js"]})]
    app = create_app(llm_factory=lambda choice=None: ScriptedLlm(replies), store=None, queue=None, workers=0)
    client = TestClient(app, base_url="http://127.0.0.1")
    assert client.post("/skills", json={"profile": PROFILE}).json() == {"skills": ["Node.js"]}
    assert client.post("/skills", json={"profile": {}}).status_code == 502
