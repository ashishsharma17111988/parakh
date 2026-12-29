"""contract/loop-cases.json holds the browser engine to this loop (ADR 0028).
Both loops replay the same scripted model and must send it the same messages.
It also records what is told to Claude and where each named service is.

To rewrite it after a deliberate change: python tests/test_loop_cases.py"""

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path

from parakh import claude, connection, llm, prompts, providers, review
from parakh.agent import run_agent
from parakh.fake import SAMPLE_PAGE, SAMPLE_PROFILE, ScriptedLlm, call_tool, sample_replies
from parakh.registry import Registry
from parakh.tools import RunState, create_tools
from parakh.tools.profile import normalize_profile

CASES = Path(__file__).resolve().parents[2] / "contract" / "loop-cases.json"
NOW = datetime(2026, 1, 15, tzinfo=UTC)


def _asks(*calls):
    """A reply asking for these tools, each as (name, arguments as written)."""
    return {
        "role": "assistant",
        "content": None,
        "tool_calls": [{"type": "function", "function": {"name": name, "arguments": raw}} for name, raw in calls],
    }


def _skills(skills, **more):
    return "match_skills", json.dumps({"skills": skills, **more})


def _quote(skill, **more):
    return {"skill": skill, "evidence": "Strong Node.js and TypeScript required", **more}


def _checks(**checks):
    return "check_dealbreakers", json.dumps(checks)


WRONG_CALLS = [
    _asks(
        ("delete_everything", "{}"),
        ("x" * 80, None),
        ("get_job_page", "not json"),
        ("get_job_page", "[1]"),
        ("get_job_page", ""),
        ("get_job_page", json.dumps({"extra": 1})),
        ("get_job_page", json.dumps({"reason": "Why", "a": 1, "b": 2})),
        ("match_skills", "{}"),
        ("get_job_page", "{}"),
        ("get_job_page", "{}"),
    ),
    _asks(
        _skills([]),
        _skills("Node.js"),
        _skills([_quote("")]),
        _skills([_quote("y" * 61, importance="vital")]),
        _skills([_quote("y" * 300)]),
        _skills([{"skill": 7, "it's\n": True}]),
        _skills([None], jobTitle={"a": [False, None, "it's"]}),
        _skills([_quote("Go")] * 41),
    ),
    _asks(
        _checks(experience={"minYears": 61, "evidence": "short"}),
        _checks(experience={"minYears": -1.5, "evidence": "We need 5+ years of experience"}),
        _checks(noticePeriod={"maxDays": 2.5, "evidence": "Notice period up to 30 days"}),
        _checks(location={"places": [], "evidence": "Senior Backend Engineer at Acme"}),
        _checks(workMode={"mode": "sometimes", "evidence": "Hybrid role."}),
        ("calculate_experience", json.dumps({"roles": [{"start": "2020-01"}]})),
    ),
    {"role": "assistant", "content": "Done."},
]

SCRIPTS = {
    "the sample review": (sample_replies(), 10),
    "wrong calls are answered, not crashed on": (WRONG_CALLS, 10),
    "the limit on model calls": ([call_tool("get_job_page", {})] * 2, 2),
    "the model fails": ([call_tool("get_job_page", {})], 5),
}


def _registry():
    profile = normalize_profile(SAMPLE_PROFILE)
    return Registry(create_tools(page=SAMPLE_PAGE, profile=profile, now=lambda: NOW, state=RunState()))


def _read(message):
    """A tool's answer as data, so that spacing does not count."""
    return {**message, "content": json.loads(message["content"])} if message["role"] == "tool" else message


def _run(replies, max_steps):
    model, events = ScriptedLlm(replies), []
    result = asyncio.run(
        run_agent(
            llm=model,
            registry=_registry(),
            system="System.",
            user_request="Request.",
            max_steps=max_steps,
            on_step=lambda event: events.append({key: value for key, value in event.items() if key != "ms"}),
        )
    )
    return {
        "replies": replies,
        "maxSteps": max_steps,
        "sent": [[_read(message) for message in call] for call in model.calls],
        "events": events,
        "result": {key: value for key, value in result.items() if key != "messages"},
    }


BLOCKS = [
    {"type": "thinking", "thinking": "", "signature": "sig"},
    {"type": "text", "text": "Reading it."},
    {"type": "tool_use", "id": "toolu_1", "name": "get_job_page", "input": {"reason": "Read"}},
    {"type": "tool_use", "id": "toolu_2", "name": "get_my_profile", "input": {}},
]


def _claude():
    reply = claude.from_claude(BLOCKS)
    messages = [
        {"role": "system", "content": "System."},
        {"role": "user", "content": "Request."},
        reply,
        {"role": "tool", "tool_call_id": "toolu_1", "content": json.dumps({"ok": True, "data": {}})},
        {"role": "tool", "tool_call_id": "toolu_2", "content": json.dumps({"ok": False, "error": "No."})},
        {"role": "assistant", "content": "Done."},
    ]
    system, turns = claude.to_claude(messages)
    return {
        "blocks": BLOCKS,
        "reply": reply,
        "messages": messages,
        "system": system,
        "turns": turns,
        "tools": claude.to_claude_tools(_registry().descriptors()),
    }


NO_TOOLS = [{"role": "assistant", "content": "A score without tools."}]
REVIEWS = {"the sample review": sample_replies(), "a model that calls no tool": NO_TOOLS}


def _review(replies):
    model, events = ScriptedLlm(replies), []
    result = asyncio.run(
        review.run_review(
            page=SAMPLE_PAGE,
            profile=SAMPLE_PROFILE,
            llm=model,
            now=lambda: NOW,
            on_step=lambda event: events.append({key: value for key, value in event.items() if key != "ms"}),
        )
    )
    return {
        "replies": replies,
        "sent": [[_read(message) for message in call] for call in model.calls],
        "events": events,
        "result": {key: value for key, value in result.items() if key != "messages"},
    }


def build():
    return {
        "reviews": {name: _review(replies) for name, replies in REVIEWS.items()},
        "connection": {
            "tool": connection.PING,
            "messages": connection.MESSAGES,
        },
        "calls": [review.LEAST_CALLS, review.USUAL_CALLS, review.MOST_CALLS],
        "system": prompts.SYSTEM_PROMPT,
        "now": NOW.isoformat(),
        "page": SAMPLE_PAGE,
        "profile": SAMPLE_PROFILE,
        "descriptors": _registry().descriptors(),
        "runs": {name: _run(*script) for name, script in SCRIPTS.items()},
        "claude": _claude(),
        "services": {
            "hosted": {
                name: {
                    "service": h.service,
                    "baseUrl": h.base_url,
                    "model": h.model,
                    "extraBody": h.extra_body,
                }
                for name, h in providers.HOSTED.items()
            },
            "ollama": providers.OLLAMA_URL,
            "openai": [llm.OPENAI_URL, llm.MODEL, llm.REASONING_EFFORT],
            "claude": [claude.MODEL, claude.EFFORT, claude.MAX_TOKENS, claude.FALLBACK_BETA],
            "seconds": [
                llm.TIMEOUT_SECONDS,
                llm.HOSTED_TIMEOUT_SECONDS,
                llm.COMPATIBLE_TIMEOUT_SECONDS,
                claude.TIMEOUT_SECONDS,
            ],
        },
    }


def test_the_cases_match_what_the_loop_does():
    assert json.loads(CASES.read_text(encoding="utf-8")) == json.loads(json.dumps(build()))


if __name__ == "__main__":
    CASES.write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
