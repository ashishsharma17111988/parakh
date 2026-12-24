"""SKILL.md is sent to the model, so it has to say what the tools really take."""

import re
from datetime import datetime, timezone

from parakh.prompts import SYSTEM_PROMPT, TOOL_GUIDE
from parakh.tools import RunState, create_tools


def registered():
    return create_tools(page={}, profile=None, now=lambda: datetime.now(timezone.utc), state=RunState())


def schema_parameters(schema, prefix=""):
    found = {}
    for name, child in schema.get("properties", {}).items():
        path = prefix + name
        found[path] = "required" if name in schema.get("required", []) else "optional"
        if child.get("type") == "array":
            found |= schema_parameters(child["items"], f"{path}[].")
        else:
            found |= schema_parameters(child, f"{path}.")
    return found


def guide_sections():
    parts = re.split(r"^## (\w+)$", TOOL_GUIDE, flags=re.MULTILINE)
    return dict(zip(parts[1::2], parts[2::2]))


def test_the_guide_is_part_of_the_system_prompt():
    assert SYSTEM_PROMPT.endswith(TOOL_GUIDE)


def test_every_tool_has_a_section_and_no_other_does():
    assert set(guide_sections()) == {tool.name for tool in registered()}


def test_each_section_lists_the_tools_parameters():
    sections = guide_sections()
    for tool in registered():
        listed = dict(re.findall(r"^- `([\w\[\].]+)` \((required|optional)\)", sections[tool.name], flags=re.MULTILINE))
        assert listed == schema_parameters(tool.parameters), tool.name
