import asyncio
import json
from types import SimpleNamespace

import anthropic
import httpx
import pytest

from parakh.claude import BLOCKS, ClaudeClient, to_claude
from parakh.config import Settings
from parakh.fake import SAMPLE_PAGE, SAMPLE_PROFILE, sample_replies
from parakh.llm import LlmError, OpenAiClient
from parakh.providers import create_llm
from parakh.review import run_review

REQUEST = httpx.Request("POST", "https://api.anthropic.com/v1/messages")


def status_error(status):
    return anthropic.APIStatusError("no", response=httpx.Response(status, request=REQUEST), body=None)


class Block(SimpleNamespace):
    def to_dict(self):
        return dict(vars(self))


class FakeApi:
    """Answers like the SDK, from the scripted OpenAI-shaped sample replies."""

    def __init__(self, replies, stop_reason=None):
        self.requests, self.replies, self.stop_reason = [], list(replies), stop_reason
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

    async def create(self, **request):
        self.requests.append(json.loads(json.dumps(request)))
        reply = self.replies.pop(0)
        calls = reply.get("tool_calls") or []
        content = [Block(type="thinking", thinking="", signature="sig")]
        content += [
            Block(type="tool_use", id=c["id"], name=c["function"]["name"], input=json.loads(c["function"]["arguments"]))
            for c in calls
        ]
        if not calls:
            content.append(Block(type="text", text=reply["content"]))
        return SimpleNamespace(
            content=content,
            stop_reason=self.stop_reason or ("tool_use" if calls else "end_turn"),
            usage=SimpleNamespace(
                input_tokens=1, output_tokens=1, cache_read_input_tokens=5, cache_creation_input_tokens=None
            ),
        )


def review(api):
    llm = ClaudeClient("key", client=api)
    return asyncio.run(
        run_review(page=dict(SAMPLE_PAGE), profile=dict(SAMPLE_PROFILE), llm=llm, on_step=lambda event: None)
    )


def test_a_whole_review_runs_on_claude_with_the_same_score_from_code():
    api = FakeApi(sample_replies())
    result = review(api)
    assert result["status"] == "done" and result["match"]["score"] == 40
    last = api.requests[-1]
    assert last["model"] == "claude-opus-5-6" and last["fallbacks"] == "default"
    assert last["system"] and last["tools"][0]["input_schema"]
    assert all(request["cache_control"] == {"type": "ephemeral"} for request in api.requests)
    # Claude's own blocks go back unchanged, and tool results follow them.
    assert last["messages"][1]["content"][0] == {"type": "thinking", "thinking": "", "signature": "sig"}
    assert last["messages"][2]["content"][0]["type"] == "tool_result"


def test_results_of_one_turn_share_one_message_and_failures_are_marked():
    def tool(i, ok):
        return {"role": "tool", "tool_call_id": i, "content": json.dumps({"ok": ok})}

    _, turns = to_claude(
        [
            {"role": "system", "content": "s"},
            {"role": "user", "content": "u"},
            {"role": "assistant", "content": None, BLOCKS: [{"type": "text", "text": "x"}]},
            tool("a", True),
            tool("b", False),
        ]
    )
    assert [block["tool_use_id"] for block in turns[2]["content"]] == ["a", "b"]
    assert turns[2]["content"][1]["is_error"] is True


def test_a_declined_reply_is_an_error_and_a_missing_key_says_where_to_put_it():
    assert "refusal" in review(FakeApi(sample_replies(), stop_reason="refusal"))["error"]
    with pytest.raises(LlmError, match="ANTHROPIC_API_KEY"):
        asyncio.run(ClaudeClient(None).chat([], []))


@pytest.mark.parametrize(
    ("problem", "words"),
    [
        (anthropic.APITimeoutError(REQUEST), "did not answer within"),
        (anthropic.APIConnectionError(request=REQUEST), "Could not reach"),
        (status_error(401), "rejected the key"),
        (status_error(500), "problem on its side"),
        (status_error(418), "status 418"),
    ],
)
def test_service_trouble_is_explained(problem, words):
    async def create(**request):
        raise problem

    api = SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(create=create)))
    with pytest.raises(LlmError, match=words):
        asyncio.run(ClaudeClient("key", client=api).chat([{"role": "user", "content": "hi"}], []))


def test_the_settings_pick_the_provider():
    assert isinstance(create_llm(Settings()), OpenAiClient)
    assert isinstance(create_llm(Settings(provider="claude")), ClaudeClient)
    with pytest.raises(ValueError, match="openai, claude"):
        create_llm(Settings(provider="other"))


def test_the_log_counts_cached_tokens(caplog):
    with caplog.at_level("INFO", logger="parakh"):
        review(FakeApi(sample_replies()))
    assert "Tokens: 7 (5 read from cache)" in caplog.text
