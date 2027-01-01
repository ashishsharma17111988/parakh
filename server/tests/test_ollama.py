"""The list is held to the same case as the browser engine's (contract/ollama-models.json)."""

import asyncio
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from parakh.api import create_app
from parakh.llm import LlmError
from parakh.ollama import installed_models
from parakh.store import MemoryJobStore

CASE = json.loads((Path(__file__).parents[2] / "contract" / "ollama-models.json").read_text(encoding="utf-8"))


def models(answer):
    return asyncio.run(installed_models(httpx.MockTransport(answer)))


def test_lists_the_models_that_can_run_a_review():
    asked = []

    def answer(request):
        asked.append(str(request.url))
        return httpx.Response(200, json=CASE["answer"])

    assert models(answer) == CASE["names"]
    assert asked == ["http://localhost:11434/api/tags"]
    assert models(lambda _: httpx.Response(200, json={"models": None})) == []


def test_says_when_ollama_is_not_running():
    def refuse(_request):
        raise httpx.ConnectError("refused")

    for answer in (refuse, lambda _: httpx.Response(200, text="not json")):
        with pytest.raises(LlmError) as error:
            models(answer)
        assert str(error.value) == CASE["notFound"]


def test_the_extension_can_ask_for_the_list():
    async def found():
        return ["llama3.2:latest"]

    app = create_app(
        llm_factory=lambda choice=None: None, store=MemoryJobStore(), queue=asyncio.Queue(), list_ollama=found
    )
    with TestClient(app, base_url="http://127.0.0.1") as http:
        assert http.get("/ollama/models").json() == {"models": ["llama3.2:latest"]}
