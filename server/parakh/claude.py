"""The only file that talks to Anthropic. The rest of the server speaks the
OpenAI message shape, so this turns it into Claude's and back. The key is given
to the SDK and never put into an error message or a log."""

import json
import logging
from typing import Any

import anthropic

from .llm import LlmError
from .privacy import describe

log = logging.getLogger("parakh")

MODEL = "claude-opus-5-6"
EFFORT = "low"
MAX_TOKENS = 16000
TIMEOUT_SECONDS = 60
# If the model declines a request, the API retries it on another Claude model.
FALLBACK_BETA = "server-side-fallback-2026-07-01"
# Claude's own reply blocks ride along on our message, because they must go back
# to the API exactly as they came.
BLOCKS = "claude_content"

STATUS_MESSAGES = {
    400: "Anthropic could not accept the request. Try again, or review a shorter job text.",
    401: "Anthropic rejected the key. Check it in Parakh settings, or ANTHROPIC_API_KEY in the server's .env file.",
    403: "This key is not allowed to use the model Parakh needs. Check the key's limits in the Claude Console.",
    404: "Anthropic does not offer the model Parakh uses to this key.",
    429: "Anthropic says the key is out of quota or sending too fast. Check your billing and try again in a minute.",
}


def to_claude(messages: list[dict]) -> tuple[str, list[dict]]:
    """Returns (system, messages). Results of one turn's tool calls must share one user message."""
    system = ""
    turns: list[dict] = []
    for message in messages:
        role = message["role"]
        if role == "system":
            system = message["content"]
        elif role == "tool":
            result = {"type": "tool_result", "tool_use_id": message["tool_call_id"], "content": message["content"]}
            if json.loads(message["content"]).get("ok") is False:
                result["is_error"] = True
            if turns and turns[-1]["role"] == "user" and isinstance(turns[-1]["content"], list):
                turns[-1]["content"].append(result)
            else:
                turns.append({"role": "user", "content": [result]})
        else:
            turns.append({"role": role, "content": message.get(BLOCKS) or message["content"]})
    return system, turns


def to_claude_tools(tools: list[dict]) -> list[dict]:
    return [
        {"name": f["name"], "description": f["description"], "input_schema": f["parameters"]}
        for f in (tool["function"] for tool in tools)
    ]


def from_claude(blocks: list[dict]) -> dict:
    text = "".join(block["text"] for block in blocks if block["type"] == "text")
    calls = [
        {
            "id": block["id"],
            "type": "function",
            "function": {"name": block["name"], "arguments": json.dumps(block["input"])},
        }
        for block in blocks
        if block["type"] == "tool_use"
    ]
    message = {"role": "assistant", "content": text or None, BLOCKS: blocks}
    if calls:
        message["tool_calls"] = calls
    return message


class ClaudeClient:
    def __init__(
        self, api_key: str | None, *, model: str = MODEL, log_messages: bool = False, client: Any = None
    ) -> None:
        self._api_key = api_key
        self._model = model
        self._log_messages = log_messages
        self._client = client  # tests pass a fake here
        self._calls = 0

    async def chat(self, messages: list, tools: list) -> dict:
        if not self._api_key:
            raise LlmError(
                "No Anthropic key is set. Add it in Parakh settings, or ANTHROPIC_API_KEY in the server's .env file."
            )
        self._client = self._client or anthropic.AsyncAnthropic(
            api_key=self._api_key, timeout=TIMEOUT_SECONDS, max_retries=1
        )
        self._calls += 1
        log.info("Model call %d: sending %d messages", self._calls, len(messages))
        if self._log_messages:
            log.info("Request:\n%s", describe(messages))

        system, turns = to_claude(messages)
        try:
            reply = await self._client.beta.messages.create(
                model=self._model,
                max_tokens=MAX_TOKENS,
                system=system,
                messages=turns,
                tools=to_claude_tools(tools),
                output_config={"effort": EFFORT},
                # Each call repeats the tools, the instructions and the history,
                # so let Claude cache them and read them back at a lower price.
                cache_control={"type": "ephemeral"},
                betas=[FALLBACK_BETA],
                fallbacks="default",
            )
        except anthropic.APITimeoutError:
            raise LlmError(f"Anthropic did not answer within {TIMEOUT_SECONDS} seconds. Try again.") from None
        except anthropic.APIConnectionError:
            raise LlmError("Could not reach Anthropic. Check the server's connection.") from None
        except anthropic.APIStatusError as error:
            fallback = (
                "Anthropic had a problem on its side. Try again in a minute."
                if error.status_code >= 500
                else f"Anthropic answered with status {error.status_code}."
            )
            raise LlmError(STATUS_MESSAGES.get(error.status_code, fallback)) from None

        # A cut off or declined reply may hold half a tool call, so none of it is used.
        if reply.stop_reason not in ("end_turn", "tool_use", "stop_sequence"):
            raise LlmError(f"Claude stopped before finishing ({reply.stop_reason}). Try again.")

        message = from_claude([block.to_dict() for block in reply.content])
        asked = [call["function"]["name"] for call in message.get("tool_calls", [])]
        usage = reply.usage
        read, written = usage.cache_read_input_tokens or 0, usage.cache_creation_input_tokens or 0
        tokens = usage.input_tokens + read + written + usage.output_tokens
        log.info(
            "Reply %d: %s. Tokens: %d (%d read from cache)",
            self._calls,
            f"asks for {', '.join(asked)}" if asked else "final answer",
            tokens,
            read,
        )
        if self._log_messages:
            log.info("Reply:\n%s", describe([message], messages))
        return message
