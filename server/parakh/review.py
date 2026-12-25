"""One review: build the tools for this page and profile, then run the loop."""

import time
from datetime import UTC, datetime

from .agent import run_agent
from .prompts import REVIEW_REQUEST, SYSTEM_PROMPT
from .registry import Registry
from .tools import RunState, create_tools
from .tools.profile import normalize_profile

NO_TOOLS_ERROR = (
    "The model answered without using Parakh's tools, so there is no score. Use a model that supports tool calling."
)


async def run_review(
    *, page, profile, llm, on_step=lambda event: None, now=lambda: datetime.now(UTC), timer=time.perf_counter
):
    state = RunState()
    tools = create_tools(page=page, profile=normalize_profile(profile), now=now, state=state)
    result = await run_agent(
        llm=llm,
        registry=Registry(tools),
        system=SYSTEM_PROMPT,
        user_request=REVIEW_REQUEST,
        on_step=on_step,
        timer=timer,
    )
    # Common with small local models: they reply in text and never call a tool.
    if result["status"] == "done" and not any(message["role"] == "tool" for message in result["messages"]):
        on_step({"type": "error", "step": 1, "error": NO_TOOLS_ERROR})
        result = {**result, "status": "error", "error": NO_TOOLS_ERROR}
    return {**result, "match": state.match}
