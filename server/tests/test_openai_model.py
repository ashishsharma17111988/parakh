import asyncio
import json

import httpx
import pytest

from parakh.config import Settings
from parakh.llm import MODEL, LlmError, OpenAiClient
from parakh.providers import create_llm, settings_for

REPLY = {"choices": [{"message": {"role": "assistant", "content": "ok"}}]}


def client(answers, model="gpt-other"):
    sent = []

    def answer(request):
        sent.append(json.loads(request.content))
        return answers[len(sent) - 1]

    return OpenAiClient("sk-secret", model=model, transport=httpx.MockTransport(answer)), sent


def test_the_model_chosen_in_settings_is_used():
    llm = create_llm(settings_for(Settings(), {"provider": "openai", "model": "gpt-other", "apiKey": "sk-mine"}))
    assert llm.model == "gpt-other"
    assert create_llm(settings_for(Settings(), {"provider": "openai", "apiKey": "sk-mine"})).model == MODEL


@pytest.mark.parametrize(
    ("status", "message"),
    [(401, "rejected the key"), (404, "no model called gpt-other"), (403, "gpt-other"), (400, "gpt-other supports")],
)
def test_a_wrong_key_or_model_gets_a_plain_message(status, message):
    llm, _ = client([httpx.Response(status, json={"error": {"message": "sk-secret"}})])
    with pytest.raises(LlmError, match=message) as error:
        asyncio.run(llm.chat([], []))
    assert "sk-secret" not in str(error.value)


def test_a_model_without_a_reasoning_setting_is_asked_again_without_it():
    refused = httpx.Response(400, json={"error": {"param": "reasoning_effort"}})
    llm, sent = client([refused, httpx.Response(200, json=REPLY)])
    assert asyncio.run(llm.chat([], []))["content"] == "ok"
    assert "reasoning_effort" in sent[0]
    assert "reasoning_effort" not in sent[1]
