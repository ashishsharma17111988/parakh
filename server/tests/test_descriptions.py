"""The model only knows a tool by its description, so every tool in every AI
feature, and every value it takes, has to have one."""

from datetime import UTC, datetime

from parakh import details, find_skills, forms
from parakh.registry import Registry
from parakh.suggest import TOOL
from parakh.tools import RunState, create_tools
from parakh.tools.profile import normalize_profile

PROFILE = normalize_profile({"skills": ["SQL"]})


def every_tool():
    def now():
        return datetime.now(UTC)

    groups = [
        create_tools(page={}, profile=PROFILE, now=now, state=RunState()),
        details._tools(PROFILE, {}, {}),
        find_skills._tools(PROFILE, {}),
        forms._tools(questions=[], profile=PROFILE, details={}, answers={}, now=now, found={}),
    ]
    return [TOOL, *(tool for group in groups for tool in Registry(group).descriptors())]


def undescribed(schema, path):
    missing = []
    for name, child in schema.get("properties", {}).items():
        if not child.get("description"):
            missing.append(f"{path}.{name}")
        missing += undescribed(child.get("items", child), f"{path}.{name}")
    return missing


def test_every_tool_and_every_value_it_takes_is_described():
    for tool in every_tool():
        function = tool["function"]
        assert function["description"], function["name"]
        assert undescribed(function["parameters"], function["name"]) == []
