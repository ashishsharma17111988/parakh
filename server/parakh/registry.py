"""The tool registry. run() never raises: every failure comes back as
{"ok": False, "error": ...} so the model can read it and recover.

A tool may answer at once or be async, as the tools from an MCP server are."""

import inspect
import json
import logging

from jsonschema import Draft202012Validator

from .privacy import where
from .tools import Tool
from .tools.result import fail

log = logging.getLogger("parakh")


# Every tool takes this first, so the model says why before it acts (ADR 0023).
REASON = {
    "type": "string",
    "description": "Fill this first. One short sentence for the user on why you are calling this tool now.",
}


def with_reason(parameters: dict) -> dict:
    return {
        **parameters,
        "properties": {"reason": REASON, **parameters["properties"]},
        "required": ["reason", *parameters.get("required", [])],
    }


def _parse(raw: str | None) -> dict | None:
    if raw in (None, ""):
        return {}
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return None
    return value if isinstance(value, dict) else None


class Registry:
    def __init__(self, tools: list[Tool]) -> None:
        self._tools = {tool.name: tool for tool in tools}

    def descriptors(self) -> list[dict]:
        return [
            {
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": with_reason(tool.parameters),
                },
            }
            for tool in self._tools.values()
        ]

    async def run(self, name: str | None, raw_arguments: str | None) -> dict:
        tool = self._tools.get(name or "")
        if tool is None:
            return fail(f'Unknown tool "{str(name)[:60]}". Available tools: {", ".join(self._tools)}.')

        arguments = _parse(raw_arguments)
        if arguments is None:
            return fail('Arguments must be a JSON object, for example {"name": "value"}. Send valid JSON.')

        # The reason is for the person. A call without one still runs, because asking again costs a model call.
        arguments.pop("reason", None)

        problems = [
            f"{error.json_path}: {error.message[:200]}"
            for error in Draft202012Validator(tool.parameters).iter_errors(arguments)
        ]
        if problems:
            return fail(f"Invalid arguments for {name}: {'; '.join(problems[:5])}.")

        try:
            result = tool.run(arguments)
            return await result if inspect.isawaitable(result) else result
        except Exception as error:
            log.error("Tool %s failed: %s", name, where(error))
            return fail(f"Tool {name} failed unexpectedly. Try again or take a different approach.")
