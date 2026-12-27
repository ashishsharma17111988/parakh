"""Date math the model gets wrong: merge overlapping roles and count months."""

import math
import re
from collections.abc import Callable
from datetime import datetime
from typing import TYPE_CHECKING

from .result import fail, ok

MONTH = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")
FIRST_YEAR = 1970

PARAMETERS = {
    "type": "object",
    "required": ["roles"],
    "additionalProperties": False,
    "properties": {
        "roles": {
            "type": "array",
            "maxItems": 30,
            "description": "Every job in the resume, with start and end months.",
            "items": {
                "type": "object",
                "required": ["start", "end"],
                "additionalProperties": False,
                "properties": {
                    "title": {
                        "type": "string",
                        "maxLength": 120,
                        "description": "Job title, used only in error messages.",
                    },
                    "start": {"type": "string", "description": "Start month as YYYY-MM, for example 2019-06."},
                    "end": {
                        "type": "string",
                        "description": "End month as YYYY-MM, or the word present for a current role.",
                    },
                },
            },
        }
    },
}


def _index(value: str) -> int | None:
    found = MONTH.match(value)
    return int(found[1]) * 12 + int(found[2]) - 1 if found else None


def _label(index: int) -> str:
    return f"{index // 12}-{index % 12 + 1:02d}"


def calculate_experience(roles: list[dict], now: datetime) -> dict:
    if not roles:
        # Not a mistake: the resume has nothing to add up, so experience stays unknown.
        return ok({"years": None, "months": 0, "ranges": [], "note": "No dated jobs, so experience is unknown."})
    now_index = now.year * 12 + now.month - 1
    ranges = []
    for position, role in enumerate(roles, 1):
        label = f'"{role["title"]}"' if role.get("title") else f"role {position}"
        start = _index(role["start"])
        end = now_index if role["end"] == "present" else _index(role["end"])
        if start is None or start < FIRST_YEAR * 12:
            return fail(f"{label}: start must look like 2019-06 (year, dash, two digit month), from {FIRST_YEAR} on.")
        if end is None:
            return fail(f"{label}: end must look like 2022-03, or the word present for a current role.")
        if start > end:
            return fail(f"{label}: start {role['start']} is after end {role['end']}. Check the dates in the resume.")
        if end > now_index:
            return fail(f"{label}: end {role['end']} is in the future. Use present for a current role.")
        ranges.append((start, end))

    merged: list[list[int]] = []
    for start, end in sorted(ranges):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])

    months = sum(end - start + 1 for start, end in merged)
    return ok(
        {
            "years": math.floor(months / 12 * 10 + 0.5) / 10,
            "months": months,
            "ranges": [{"start": _label(start), "end": _label(end)} for start, end in merged],
            "note": "Overlapping roles are counted once and gaps are not counted. Both end months are included.",
        }
    )


def calculate_experience_tool(now: Callable[[], datetime], state: "RunState") -> tuple[str, str, dict, Callable]:
    def run(arguments: dict) -> dict:
        result = calculate_experience(arguments["roles"], now())
        if result["ok"] and result["data"]["years"] is not None:
            state.experience_years = result["data"]["years"]
        return result

    return (
        "calculate_experience",
        "Work out total years of professional experience from the roles in the resume. Overlapping roles count once. "
        "Read the roles and dates from get_my_profile, then pass every role here. "
        "Skip this tool if the profile has no dated jobs.",
        PARAMETERS,
        run,
    )


if TYPE_CHECKING:
    from . import RunState
