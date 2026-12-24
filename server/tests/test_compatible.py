import asyncio
import json

import httpx
import pytest

from parakh.config import Settings
from parakh.fake import SAMPLE_PAGE, SAMPLE_PROFILE
from parakh.llm import CompatibleClient, LlmError
from parakh.providers import create_llm, has_key
from parakh.review import NO_TOOLS_ERROR, run_review

REPLY = {"choices": [{"message": {"role": "assistant", "content": "ok"}}]}


def ask(llm, status=200):
    seen = []

    def answer(request):
        seen.append(request)
        return httpx.Response(status, json=REPLY)

    llm._transport = httpx.MockTransport(answer)
    asyncio.run(llm.chat([{"role": "user", "content": "hi"}], []))
    return seen[0]


def test_ollama_needs_only_a_model_and_gets_no_other_services_key():
    settings = Settings(provider="ollama", model="llama3.2", openai_api_key="sk-openai", anthropic_api_key="sk-ant")
    assert has_key(settings)
    request = ask(create_llm(settings))
    assert str(request.url) == "http://localhost:11434/v1/chat/completions"
    assert "authorization" not in request.headers
    body = json.loads(request.content)
    assert body["model"] == "llama3.2" and "reasoning_effort" not in body


def test_a_compatible_service_gets_its_own_key():
    settings = Settings(
        provider="compatible",
        base_url="https://models.example/v1/",
        model="m",
        api_key="own",
        openai_api_key="sk-openai",
    )
    request = ask(create_llm(settings))
    assert str(request.url) == "https://models.example/v1/chat/completions"
    assert request.headers["authorization"] == "Bearer own"


@pytest.mark.parametrize(
    "settings",
    [
        Settings(provider="ollama"),
        Settings(provider="compatible", model="m"),
        Settings(provider="compatible", model="m", base_url="http://models.example/v1"),
    ],
)
def test_missing_or_unsafe_settings_stop_the_server(settings):
    with pytest.raises(ValueError, match="PARAKH_BASE_URL"):
        create_llm(settings)


def test_a_missing_model_says_how_to_get_it():
    with pytest.raises(LlmError, match=r"ollama pull llama3\.2"):
        ask(CompatibleClient(None, base_url="http://localhost:11434/v1", model="llama3.2"), status=404)


def test_a_model_that_ignores_the_tools_is_an_error_that_says_what_to_change():
    class TextOnly:
        async def chat(self, messages, tools):
            return {"role": "assistant", "content": "Looks like a great match!"}

    events = []
    result = asyncio.run(run_review(page=SAMPLE_PAGE, profile=SAMPLE_PROFILE, llm=TextOnly(), on_step=events.append))
    assert result["status"] == "error" and result["error"] == NO_TOOLS_ERROR
    assert events[-1]["type"] == "error"
