import asyncio

from fastapi.testclient import TestClient

from parakh.api import create_app
from parakh.config import Settings
from parakh.fake import call_tool
from parakh.providers import create_llm, settings_for
from parakh.store import MemoryJobStore

ENV = Settings(
    openai_api_key="sk-env",
    anthropic_api_key="sk-ant-env",
    base_url="https://env.example/v1",
    model="env-model",
    api_key="env-key",
)


def test_a_key_from_env_never_follows_the_user_to_another_address():
    chosen = settings_for(ENV, {"provider": "compatible", "baseUrl": "https://other.example/v1", "model": "m"})
    assert chosen.api_key is None
    llm = create_llm(chosen)
    assert llm.base_url == "https://other.example/v1" and llm._api_key is None
    ollama = create_llm(
        settings_for(ENV, {"provider": "ollama", "model": "llama3.2", "baseUrl": "https://evil.example"})
    )
    assert ollama.base_url == "http://localhost:11434/v1" and ollama._api_key is None


def test_openai_and_claude_use_the_given_key_or_else_the_one_in_env():
    assert create_llm(settings_for(ENV, {"provider": "openai", "apiKey": "sk-mine"}))._api_key == "sk-mine"
    assert create_llm(settings_for(ENV, {"provider": "claude"}))._api_key == "sk-ant-env"


def client(reply, seen):
    class Llm:
        async def chat(self, messages, tools):
            return reply

    def factory(choice=None):
        seen.append(choice)
        if choice and choice["provider"] == "ollama" and not choice["model"]:
            raise ValueError("Set a model.")
        return Llm()

    return TestClient(
        create_app(llm_factory=factory, store=MemoryJobStore(), queue=asyncio.Queue()), base_url="http://127.0.0.1"
    )


def test_the_connection_check_needs_a_tool_call():
    seen = []
    body = {"model": {"provider": "claude", "apiKey": "sk-secret"}}
    with client(call_tool("ping", {}), seen) as http:
        assert http.post("/connection", json=body).json() == {"ok": True}
        assert seen[-1]["apiKey"] == "sk-secret"
        assert http.post("/connection", json={}).json() == {"ok": True} and seen[-1] is None
        bad = http.post("/connection", json={"model": {"provider": "ollama"}})
        assert bad.status_code == 502 and bad.json()["detail"] == "Set a model."
    with client({"role": "assistant", "content": "pong"}, seen) as http:
        answer = http.post("/connection", json=body)
        assert (
            answer.status_code == 502 and "tool calling" in answer.json()["detail"] and "sk-secret" not in answer.text
        )
