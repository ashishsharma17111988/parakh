import asyncio
import time

import httpx
from fastapi.testclient import TestClient

from parakh.api import create_app
from parakh.fake import call_tool, SAMPLE_PAGE, SAMPLE_PROFILE, SAMPLE_SCORE, ScriptedLlm, sample_replies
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
    try:
        asyncio.run(llm.chat([], []))
    except LlmError as error:
        assert "rejected the key" in str(error) and key not in str(error)
    else:
        raise AssertionError("expected an error")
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
