"""The tool registry. run() never raises: every failure comes back as
{"ok": False, "error": ...} so the model can read it and recover."""

import json
import logging

from jsonschema import Draft202012Validator

from .privacy import where
from .tools.result import fail

log = logging.getLogger("parakh")


def _parse(raw):
    if raw in (None, ""):
        return {}
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return None
    return value if isinstance(value, dict) else None


class Registry:
    def __init__(self, tools):
        self._tools = {tool.name: tool for tool in tools}

    def descriptors(self):
        return [
            {
                "type": "function",
                "function": {"name": tool.name, "description": tool.description, "parameters": tool.parameters},
            }
            for tool in self._tools.values()
        ]

    def run(self, name, raw_arguments):
        tool = self._tools.get(name)
        if tool is None:
            return fail(f'Unknown tool "{str(name)[:60]}". Available tools: {", ".join(self._tools)}.')

        arguments = _parse(raw_arguments)
        if arguments is None:
            return fail('Arguments must be a JSON object, for example {"name": "value"}. Send valid JSON.')

        problems = [
            f"{error.json_path}: {error.message[:200]}"
            for error in Draft202012Validator(tool.parameters).iter_errors(arguments)
        ]
        if problems:
            return fail(f"Invalid arguments for {name}: {'; '.join(problems[:5])}.")

        try:
            return tool.run(arguments)
        except Exception as error:
            log.error("Tool %s failed: %s", name, where(error))
            return fail(f"Tool {name} failed unexpectedly. Try again or take a different approach.")
