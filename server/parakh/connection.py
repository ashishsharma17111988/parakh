"""Checks a model before the user relies on it: can it be reached, and does it
call a tool when asked? Reviews need both. No user data is sent."""

from .ports import LanguageModel

PING = {
    "type": "function",
    "function": {
        "name": "ping",
        "description": "Check the connection.",
        "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
    },
}
MESSAGES = [
    {"role": "system", "content": "This is a connection check. Call the ping tool."},
    {"role": "user", "content": "Call ping now."},
]


class ConnectionCheckError(Exception):
    pass


async def check_model(llm: LanguageModel) -> None:
    reply = await llm.chat(list(MESSAGES), [PING])
    if not reply.get("tool_calls"):
        raise ConnectionCheckError(
            "The model answered but did not call the test tool, so it cannot run reviews. Pick a model that supports tool calling."
        )
