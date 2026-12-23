"""One review: build the tools for this page and profile, then run the loop."""

from datetime import datetime, timezone

from .agent import run_agent
from .prompts import REVIEW_REQUEST, SYSTEM_PROMPT
from .registry import Registry
from .tools import RunState, create_tools
from .tools.profile import normalize_profile


async def run_review(*, page, profile, llm, on_step=lambda event: None, now=lambda: datetime.now(timezone.utc)):
    state = RunState()
    tools = create_tools(page=page, profile=normalize_profile(profile), now=now, state=state)
    result = await run_agent(llm=llm, registry=Registry(tools), system=SYSTEM_PROMPT, user_request=REVIEW_REQUEST, on_step=on_step)
    return {**result, "match": state.match}
