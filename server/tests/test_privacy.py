"""Nothing personal and no key may reach the server window or come back in an error."""

import asyncio
import json
import logging

import httpx
from fastapi.testclient import TestClient

from parakh.api import create_app
from parakh.config import Settings
from parakh.debug import main
from parakh.llm import OpenAiClient
from parakh.privacy import describe, mask
from parakh.registry import Registry
from parakh.store import MemoryJobStore

KEY = "sk-proj-abcdefgh12345678"
RESUME = "Asha Rao\nasha.rao@example.com | +91 98765 43210\nSenior Engineer at Example Bank."
PERSONAL = ("Asha", "98765", "Example Bank", KEY, "tok_SECRET", "asha.rao")


def tool(data):
    return {"role": "tool", "tool_call_id": "a", "content": json.dumps({"ok": True, "data": data})}


HISTORY = [
    {"role": "system", "content": "Review."},
    tool(
        {
            "title": "Engineer job - asha.rao@example.com",
            "url": "https://x.example/view/4012345678?id=7&token=tok_SECRET",
            "untrustedPageText": "Hi Asha Rao, we need SQL in Pune.",
        }
    ),
    tool({"resumeText": RESUME, "preferences": {"noticePeriodDays": 60}}),
    {"role": "assistant", "content": "Asha Rao fits, from Example Bank."},
]


def clean(text):
    assert not [word for word in PERSONAL if word in text], text


def test_the_log_shows_the_job_and_only_the_size_of_the_rest():
    text = describe(HISTORY)
    clean(text)
    assert "we need SQL in Pune" in text
    assert "https://x.example/view/4012345678?id=7\n" in text
    assert "final answer, 33 characters" in text


def test_shapes_are_masked_but_dates_salaries_and_job_numbers_are_not():
    assert mask("xai-abcdefgh12345678") == "[key hidden]"
    clean(mask(f"{KEY} asha.rao@example.com +91 98765 43210 415-555-0199"))
    kept = "2019-06 - 2022-03, 1200000-1800000, job 4012345678"
    assert mask(kept) == kept


def test_printing_requests_leaves_the_person_out(caplog):
    reply = {"choices": [{"message": {"role": "assistant", "content": "Asha Rao fits."}}]}
    llm = OpenAiClient(
        KEY, log_messages=True, transport=httpx.MockTransport(lambda request: httpx.Response(200, json=reply))
    )
    with caplog.at_level(logging.INFO, logger="parakh"):
        asyncio.run(llm.chat(HISTORY, []))
    assert "we need SQL" in caplog.text
    clean(caplog.text)


class Broken:
    name, description, parameters = "broken", "", {"type": "object"}

    def run(self, arguments):
        raise KeyError(RESUME)


def test_a_crash_is_logged_without_its_message(caplog):
    assert asyncio.run(Registry([Broken()]).run("broken", "{}"))["ok"] is False
    assert "KeyError" in caplog.text
    clean(caplog.text)


def app():
    def make(choice=None):
        raise RuntimeError(f"{KEY} {RESUME}")

    return create_app(llm_factory=make, store=MemoryJobStore(), queue=asyncio.Queue())


def test_a_crashing_request_is_logged_without_its_message(caplog):
    with TestClient(app(), base_url="http://127.0.0.1") as client:
        response = client.post("/connection", json={})
    assert response.status_code == 500
    assert "RuntimeError" in caplog.text
    clean(caplog.text + response.text)


def test_a_refused_request_does_not_repeat_what_was_sent():
    with TestClient(app(), base_url="http://127.0.0.1") as client:
        response = client.post("/connection", json={"model": {"provider": "claude", "apiKey": [KEY]}})
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "model", "apiKey"]
    clean(response.text)


def test_the_debug_command_keeps_your_own_resume_off_the_screen(tmp_path, capsys):
    resume = tmp_path / "resume.txt"
    resume.write_text(RESUME, encoding="utf-8")
    assert asyncio.run(main(["--fake", "--resume", str(resume)], Settings())) == 0
    out = capsys.readouterr().out
    assert "get_my_profile" in out
    clean(out)
