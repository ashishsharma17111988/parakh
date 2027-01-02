"""Brings an MCP server's tools into Parakh's agent loop.

Each MCP tool becomes an ordinary Tool, so the loop, the registry's schema
check and the trace work as they do for Parakh's own tools. Three things are
added on the way:

- every answer, good or bad, becomes Parakh's {"ok": ...} envelope, so the
  model reads MCP errors the same way as its own tools' errors
- a tool that draws a page (MCP apps) gives the model its short text only,
  never the page
- when the server asks the person something (a delete, for example), the
  question goes to `ask`, which is the person at the keyboard, never the model
"""

import json
from collections.abc import AsyncIterator, Awaitable, Callable, Collection
from contextlib import asynccontextmanager
from typing import Any

from fastmcp import Client
from fastmcp.client.elicitation import ElicitResult
from mcp.types import TextContent

from .tools import Tool

CALL_TIMEOUT_SECONDS = 60.0
MAX_RESULT_CHARS = 16_000
MAX_DESCRIPTION = 1_024
Ask = Callable[[str], Awaitable[bool]]


def failure(code: str, message: str, next_step: str, *, retryable: bool = False) -> dict:
    # "error" is what Parakh's own tools use, so the trace prints both alike.
    return {
        "ok": False,
        "error": message,
        "code": code,
        "message": message,
        "next_step": next_step,
        "retryable": retryable,
    }


def _text(result: Any) -> str:
    return "\n".join(block.text for block in result.content or [] if isinstance(block, TextContent))


def to_envelope(result: Any, draws_a_page: bool) -> dict:
    """The MCP server's answer as the model should read it."""
    text = _text(result)
    if result.is_error:
        try:
            sent = json.loads(text)
        except ValueError:
            sent = None
        if isinstance(sent, dict) and sent.get("ok") is False and "code" in sent:
            return failure(
                str(sent["code"]),
                str(sent.get("message", "")),
                str(sent.get("next_step", "")),
                retryable=bool(sent.get("retryable")),
            )
        return failure(
            "tool_error", text[:500] or "The tool failed.", "Read the message, fix the call or tell the user."
        )
    if draws_a_page:
        return {"ok": True, "data": {"summary": text[:2_000]}}
    data = result.structured_content
    answer = (
        data if isinstance(data, dict) and "ok" in data else {"ok": True, "data": data if data is not None else text}
    )
    if len(json.dumps(answer)) > MAX_RESULT_CHARS:
        return failure("too_large", "The tool's answer was too large to read.", "Ask for fewer results.")
    return answer


def _draws_a_page(tool: Any) -> bool:
    meta = tool.meta or {}
    return isinstance(meta.get("ui"), dict) and "resourceUri" in meta["ui"]


def _problem(error: Exception) -> dict:
    """A call that never reached a tool. Only the kind of problem is passed on."""
    words = str(error).lower()
    if "elicitation" in words:
        return failure(
            "approval_unavailable",
            "The server asked for the user's approval, but nobody could be asked.",
            "Tell the user to run the step themselves. Nothing was changed.",
        )
    if "timed out" in words or "timeout" in words:
        return failure("upstream_timeout", "The MCP server did not answer in time.", "Try once more.", retryable=True)
    return failure(
        "mcp_unreachable",
        "The MCP server could not run the tool.",
        "Tell the user to check that the Parakh Prep server is running (python -m parakh_mcp).",
        retryable=True,
    )


def wrap(client: Client, tool: Any) -> Tool:
    draws_a_page = _draws_a_page(tool)

    async def run(arguments: dict) -> dict:
        try:
            result = await client.call_tool(tool.name, arguments, raise_on_error=False, timeout=CALL_TIMEOUT_SECONDS)
        except Exception as error:
            return _problem(error)
        return to_envelope(result, draws_a_page)

    return Tool(tool.name, (tool.description or "")[:MAX_DESCRIPTION], tool.input_schema, run)


def approval_handler(ask: Ask) -> Callable[..., Awaitable[ElicitResult]]:
    async def handle(message: str, _response_type: object, _params: object, _context: object) -> ElicitResult:
        if await ask(message):
            return ElicitResult(action="accept", content={"confirm": True})
        return ElicitResult(action="decline")

    return handle


@asynccontextmanager
async def mcp_tools(
    target: Any,
    *,
    ask: Ask,
    token: str | None = None,
    taken: Collection[str] = (),
) -> AsyncIterator[list[Tool]]:
    """Connects, lists the server's tools and keeps the connection open while
    they are in use. `target` is the server's address, or the server itself in tests."""
    # A server passed in directly (tests) runs in memory and takes no token.
    auth = token if isinstance(target, str) else None
    client = Client(target, auth=auth, elicitation_handler=approval_handler(ask), timeout=CALL_TIMEOUT_SECONDS)
    async with client:
        listed = await client.list_tools()
        clash = sorted(set(taken) & {tool.name for tool in listed})
        if clash:
            raise ValueError(f"The MCP server has tools with Parakh's own names: {', '.join(clash)}.")
        yield [wrap(client, tool) for tool in listed]
