import asyncio
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from parakh.api import create_app
from parakh.fake import SAMPLE_PAGE, SAMPLE_PROFILE, SAMPLE_SCORE, ScriptedLlm, call_tool, sample_replies
from parakh.llm import LlmError, OpenAiClient
from parakh.store import MemoryJobStore

BODY = {"page": SAMPLE_PAGE, "profile": SAMPLE_PROFILE}
EXTENSION = {"origin": "chrome-extension://abcdef"}


def scripted():
    return ScriptedLlm(sample_replies())


class NeverAnswers:
    async def chat(self, messages, tools):
        await asyncio.sleep(60)


def client(llm_factory):
    app = create_app(llm_factory=llm_factory, store=MemoryJobStore(), queue=asyncio.Queue(maxsize=3))
    return TestClient(app, base_url="http://127.0.0.1")


def wait_for(http, job_id, status):
    for _ in range(200):
        job = http.get(f"/reviews/{job_id}").json()
        if job["status"] == status:
            return job
        time.sleep(0.01)
    raise AssertionError(f"never became {status}: {job['status']}")


def test_a_review_is_queued_then_polled_until_done():
    with client(scripted) as http:
        added = http.post("/reviews", json=BODY, headers=EXTENSION)
        assert added.status_code == 202
        job = wait_for(http, added.json()["id"], "done")
        assert job["match"]["score"] == SAMPLE_SCORE
        assert [event["type"] for event in job["events"]].count("model") == 6


def test_a_running_review_can_be_cancelled_and_the_queue_goes_on():
    with client(NeverAnswers) as http:
        ids = [http.post("/reviews", json=BODY).json()["id"] for _ in range(3)]
        wait_for(http, ids[0], "running")
        assert http.get(f"/reviews/{ids[2]}").json()["status"] == "queued"
        assert http.delete(f"/reviews/{ids[0]}").status_code == 200
        wait_for(http, ids[2], "running")
        assert http.delete(f"/reviews/{ids[0]}").status_code == 404


class Breaks:
    async def chat(self, messages, tools):
        return "not a message, so the loop trips over it"


def test_a_bug_in_a_review_ends_it_and_the_queue_goes_on():
    llms = [Breaks(), scripted()]
    with client(lambda: llms.pop(0)) as http:
        first, second = (http.post("/reviews", json=BODY).json()["id"] for _ in range(2))
        assert "stopped unexpectedly" in wait_for(http, first, "error")["error"]
        wait_for(http, second, "done")


def test_web_pages_and_other_host_names_are_refused():
    with client(scripted) as http:
        assert http.post("/reviews", json=BODY, headers={"origin": "https://evil.example"}).status_code == 403
        assert http.get("/reviews/x", headers={"host": "evil.example"}).status_code == 400
        assert http.get("/reviews/x").status_code == 404


def test_openai_errors_never_contain_the_key():
    key = "sk-proj-secret0123456789"
    seen = []

    def answer(request):
        seen.append(request.headers["authorization"])
        return httpx.Response(401, json={"error": {"message": key}})

    llm = OpenAiClient(key, transport=httpx.MockTransport(answer))
    with pytest.raises(LlmError, match="rejected the key") as error:
        asyncio.run(llm.chat([], []))
    assert key not in str(error.value)
    assert seen == [f"Bearer {key}"]


def test_a_full_queue_says_to_try_later():
    with client(NeverAnswers) as http:
        codes = [http.post("/reviews", json=BODY).status_code for _ in range(8)]
        assert 429 in codes


def test_a_suggestion_is_answered_directly_and_a_bad_draft_explains_itself():
    replies = [
        call_tool("resume_line", {"line": "Ran services on Kubernetes."}),
        {"role": "assistant", "content": "no"},
    ]
    llm = ScriptedLlm(replies)
    with client(lambda: llm) as http:
        body = {"skill": "kubernetes", "done": "Ran our services on it for a year"}
        assert http.post("/suggestions", json=body, headers=EXTENSION).json()["line"] == "Ran services on Kubernetes."
        failed = http.post("/suggestions", json=body, headers=EXTENSION)
        assert failed.status_code == 502 and "did not return" in failed.json()["detail"]
        assert http.post("/suggestions", json={**body, "done": "x"}).status_code == 422


def test_details_takes_the_answers_on_screen_and_says_why_it_cannot():
    llm = ScriptedLlm(
        [
            call_tool("get_my_profile", {}),
            call_tool(
                "save_answer",
                {"question": "Tell us about yourself", "answer": "I am a backend engineer who builds services."},
            ),
            {"role": "assistant", "content": "Done."},
        ]
    )
    body = {"profile": SAMPLE_PROFILE, "answers": {"Tell us about yourself": "I build services."}}
    with client(lambda choice=None: llm) as http:
        drafted = http.post("/details", json=body, headers=EXTENSION)
        assert "backend engineer" in drafted.json()["answers"]["Tell us about yourself"]
        assert "I build services." in llm.calls[0][1]["content"]
        failed = http.post("/details", json={"profile": {}}, headers=EXTENSION)
        assert failed.status_code == 502 and "resume" in failed.json()["detail"]


def test_a_review_stops_at_the_persons_own_limit_on_calls():
    llm = ScriptedLlm([call_tool("get_job_page", {})] * 20)
    with client(lambda: llm) as http:
        added = http.post("/reviews", json={**BODY, "maxCalls": 5}, headers=EXTENSION)
        job = wait_for(http, added.json()["id"], "step_limit")
        assert len(llm.calls) == 5
        assert job["events"][-1] == {"type": "step_limit", "maxSteps": 5}
        for out_of_range in (3, 21):
            assert http.post("/reviews", json={**BODY, "maxCalls": out_of_range}).status_code == 422


@pytest.mark.parametrize(("path", "most"), [("/details", 6), ("/skills", 4)])
def test_the_smaller_jobs_have_a_lower_fixed_limit(path, most):
    llm = ScriptedLlm([call_tool("get_my_profile", {})] * 20)
    with client(lambda: llm) as http:
        assert http.post(path, json={"profile": SAMPLE_PROFILE}).status_code == 502
    assert len(llm.calls) == most


def test_drafting_answers_on_a_form_has_a_lower_fixed_limit():
    llm = ScriptedLlm([call_tool("get_form_questions", {})] * 20)
    field = {"id": "f1", "label": "Why this company?", "type": "textarea"}
    with client(lambda: llm) as http:
        http.post("/forms", json={"profile": SAMPLE_PROFILE, "fields": [field], "useAi": True})
    assert len(llm.calls) == 6


def test_a_long_dropdown_is_accepted():
    # A list of fields of study or schools can run past a thousand.
    listed = {"id": "p0", "label": "Field of study", "type": "select", "options": [f"o{n}" for n in range(2000)]}
    with client(lambda: ScriptedLlm([])) as http:
        assert http.post("/forms", json={"fields": [listed], "profile": {}}).status_code == 200
