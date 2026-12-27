"""One review: build the tools for this page and profile, then run the loop."""

import time
from collections.abc import Callable
from datetime import UTC, datetime

from .agent import run_agent
from .ports import LanguageModel
from .prompts import REVIEW_REQUEST, SYSTEM_PROMPT
from .registry import Registry
from .tools import RunState, create_tools
from .tools.profile import normalize_profile

# The most model calls one review may make. The person can change it in settings,
# within this range (src/tools/call-limit.js has the same numbers).
LEAST_CALLS, USUAL_CALLS, MOST_CALLS = 4, 10, 20

NO_TOOLS_ERROR = (
    "The model answered without using Parakh's tools, so there is no score. Use a model that supports tool calling."
)


async def run_review(
    *,
    page: dict,
    profile: dict,
    llm: LanguageModel,
    max_calls: int = USUAL_CALLS,
    on_step: Callable[[dict], None] = lambda event: None,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
    timer: Callable[[], float] = time.perf_counter,
) -> dict:
    state = RunState()
    tools = create_tools(page=page, profile=normalize_profile(profile), now=now, state=state)
    result = await run_agent(
        llm=llm,
        registry=Registry(tools),
        system=SYSTEM_PROMPT,
        user_request=REVIEW_REQUEST,
        max_steps=max_calls,
        on_step=on_step,
        timer=timer,
    )
    # Common with small local models: they reply in text and never call a tool.
    if result["status"] == "done" and not any(message["role"] == "tool" for message in result["messages"]):
        on_step({"type": "error", "step": 1, "error": NO_TOOLS_ERROR})
        result = {**result, "status": "error", "error": NO_TOOLS_ERROR}
    return {**result, "match": state.match}
