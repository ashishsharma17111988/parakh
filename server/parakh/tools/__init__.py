"""One run's tools and what they learn. A new set is made per review, so
nothing leaks between reviews."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

from .dealbreakers import check_dealbreakers_tool
from .experience import calculate_experience_tool
from .job_page import get_job_page_tool
from .match_skills import match_skills_tool
from .my_profile import get_my_profile_tool


@dataclass
class Tool:
    name: str
    description: str
    parameters: dict
    run: Callable


@dataclass
class RunState:
    """Later tools read this to check the model, for example match_skills
    checks quotes against the page text that get_job_page stored."""

    page_text: str | None = None
    experience_years: float | None = None
    match: dict | None = None


def create_tools(*, page: dict, profile: dict | None, now: Callable[[], datetime], state: RunState) -> list[Tool]:
    factories = [
        get_job_page_tool(page, state),
        get_my_profile_tool(profile),
        match_skills_tool(profile, state, page.get("spotted", [])),
        check_dealbreakers_tool(profile, state),
        calculate_experience_tool(now, state),
    ]
    return [Tool(*parts) for parts in factories]
