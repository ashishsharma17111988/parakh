"""Grok, Gemini and OpenRouter: the services that are one line in a table."""

import asyncio
import json
from typing import get_args

import httpx
import pytest

from parakh.api import ModelChoice
from parakh.config import Settings
from parakh.fake import SAMPLE_PAGE, SAMPLE_PROFILE, sample_replies
from parakh.llm import LlmError
from parakh.providers import PROVIDERS, create_llm, has_key, key_name, settings_for
from parakh.review import run_review

OK = {"choices": [{"message": {"role": "assistant", "content": "ok"}}]}
ENV = Settings(openai_api_key="sk-openai", anthropic_api_key="sk-ant", base_url="https://env.example/v1")


def connect(llm, answers):
    """Puts a fake network under the client and returns the requests it gets."""
    seen = []

    def answer(request):
        seen.append(request)
        return answers[len(seen) - 1]

    llm._transport = httpx.MockTransport(answer)
    return seen


def pick(provider, **choice):
    return create_llm(settings_for(ENV, {"provider": provider, "apiKey": "own-key", **choice}))


def test_the_api_accepts_every_provider_the_server_knows():
    assert get_args(ModelChoice.model_fields["provider"].annotation) == PROVIDERS


@pytest.mark.parametrize(
    ("provider", "model", "url", "sent_model"),
    [
        ("grok", "", "https://api.grok.com/v1/chat/completions", "grok-4.7"),
        ("grok", "grok-other", "https://api.grok.com/v1/chat/completions", "grok-other"),
        (
            "gemini",
            "",
            "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            "gemini-3.8-flash",
        ),
        ("openrouter", "company/model", "https://openrouter.ai/api/v1/chat/completions", "company/model"),
    ],
)
def test_the_key_goes_to_the_services_own_address(provider, model, url, sent_model):
    llm = pick(provider, model=model, baseUrl="https://evil.example")
    seen = connect(llm, [httpx.Response(200, json=OK)])
    asyncio.run(llm.chat([], []))
    body = json.loads(seen[0].content)
    assert str(seen[0].url) == url and seen[0].headers["authorization"] == "Bearer own-key"
    assert body["model"] == sent_model
    assert body.get("reasoning_effort") == (None if provider == "openrouter" else "low")


def test_the_env_key_goes_only_to_the_service_env_names():
    env = Settings(provider="grok", api_key="grok-key", openai_api_key="sk-openai")
    assert create_llm(env)._api_key == "grok-key"
    assert create_llm(settings_for(env, {"provider": "grok"}))._api_key == "grok-key"
    assert create_llm(settings_for(env, {"provider": "gemini"}))._api_key is None


def test_a_missing_key_is_named_before_any_call():
    missing = Settings(provider="grok", openai_api_key="sk-openai")
    assert not has_key(missing) and key_name(missing) == "PARAKH_API_KEY"
    llm = create_llm(missing)
    seen = connect(llm, [])
    with pytest.raises(LlmError, match="No Grok key is set"):
        asyncio.run(llm.chat([], []))
    assert seen == []


def test_openrouter_needs_a_model():
    with pytest.raises(ValueError, match="Choose a model for OpenRouter"):
        pick("openrouter")


@pytest.mark.parametrize(
    ("status", "message"),
    [
        (400, "Check the key"),
        (401, "Grok rejected the key"),
        (402, "out of credit"),
        (403, "grok-4.7"),
        (404, "no model called grok-4.7"),
    ],
)
def test_a_refusal_gets_a_plain_message_without_the_key(status, message):
    llm = pick("grok")
    connect(llm, [httpx.Response(status, json={"error": "Incorrect API key provided: own-key"})])
    with pytest.raises(LlmError, match=message) as error:
        asyncio.run(llm.chat([], []))
    assert "own-key" not in str(error.value)


def test_a_grok_model_without_a_reasoning_setting_is_asked_again_without_it():
    llm = pick("grok", model="grok-plain")
    refused = httpx.Response(400, json={"error": "Model grok-plain does not support parameter reasoningEffort."})
    seen = connect(llm, [refused, httpx.Response(200, json=OK)])
    assert asyncio.run(llm.chat([], []))["content"] == "ok"
    assert "reasoning_effort" not in json.loads(seen[1].content)


def test_a_whole_review_runs_and_extra_reply_fields_are_sent_back():
    """Gemini signs its tool calls and refuses the next request if the signature is gone."""
    replies = sample_replies()
    replies[0]["tool_calls"][0]["extra_content"] = {"google": {"thought_signature": "signed"}}
    llm = pick("gemini")
    seen = connect(llm, [httpx.Response(200, json={"choices": [{"message": reply}]}) for reply in replies])
    result = asyncio.run(run_review(page=SAMPLE_PAGE, profile=SAMPLE_PROFILE, llm=llm, on_step=lambda event: None))
    assert result["status"] == "done" and result["match"]["score"] is not None
    second = json.loads(seen[1].content)
    assert second["tools"] and "signed" in json.dumps(second["messages"])
