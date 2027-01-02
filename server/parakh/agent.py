"""The agent loop. The model and the tools are passed in.

Every call to the model carries the whole conversation so far: the system
message, the request, each model reply, each tool call and each tool result.
"""

import json
import time
from collections.abc import Callable

from .ports import LanguageModel
from .registry import Registry

MAX_TOOL_CALLS_PER_STEP = 8


async def run_agent(
    *,
    llm: LanguageModel,
    registry: Registry,
    system: str,
    user_request: str,
    max_steps: int,
    on_step: Callable[[dict], None] = lambda event: None,
    finished: Callable[[], bool] = lambda: False,
    timer: Callable[[], float] = time.perf_counter,
) -> dict:
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user_request}]
    tools = registry.descriptors()

    def since(started: float) -> int:  # milliseconds, for the trace
        return round((timer() - started) * 1000)

    for step in range(1, max_steps + 1):
        sent = len(messages)
        started = timer()
        try:
            reply = await llm.chat(list(messages), tools)
        except Exception as error:
            on_step({"type": "error", "step": step, "error": str(error)})
            return {"status": "error", "error": str(error), "messages": messages}

        messages.append(reply)
        on_step({"type": "model", "step": step, "sent": sent, "message": reply, "ms": since(started)})

        calls = reply.get("tool_calls") or []
        if not calls:
            answer = reply.get("content") or ""
            on_step({"type": "final", "step": step, "answer": answer})
            return {"status": "done", "answer": answer, "messages": messages}

        for index, call in enumerate(calls):
            call_id = call.get("id") or f"call_{step}_{index}"
            function = call.get("function") or {}
            name, arguments = function.get("name"), function.get("arguments")
            on_step({"type": "tool_call", "step": step, "id": call_id, "name": name, "arguments": arguments})

            started = timer()
            if index >= MAX_TOOL_CALLS_PER_STEP:
                result = {
                    "ok": False,
                    "error": f"Too many tool calls at once. Ask for at most {MAX_TOOL_CALLS_PER_STEP} per step.",
                }
            else:
                result = await registry.run(name, arguments)

            messages.append({"role": "tool", "tool_call_id": call_id, "content": json.dumps(result)})
            on_step(
                {
                    "type": "tool_result",
                    "step": step,
                    "id": call_id,
                    "name": name,
                    "result": result,
                    "ms": since(started),
                }
            )

        # A tool has all that was wanted, so no further call is made for a closing remark.
        if finished():
            return {"status": "done", "answer": "", "messages": messages}

    on_step({"type": "step_limit", "maxSteps": max_steps})
    return {"status": "step_limit", "messages": messages}
