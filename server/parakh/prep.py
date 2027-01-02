"""Build an interview prep pack from the terminal: Parakh's agent loop with
its own job tools plus the Parakh Prep MCP server's tools.

    python -m parakh_mcp            in one terminal (the MCP server)
    python -m parakh.prep --fake    in another

--fake    scripted model replies: free, no model key (the MCP server still runs for real)
--pdb     stop in pdb before every model call
--job     a text file with the job (a sample Zomato job if left out)
--resume  a text file with your resume (a sample resume if left out). The log and the
          terminal then show only tool names and sizes
--reader  connect with the read-only token, to see the server refuse a change
--ask     your own request instead of the sample one
--log     where to write the run's log (server/logs/prep-<time>.jsonl if left out)
"""

import argparse
import asyncio
import json
import sys
from collections.abc import Callable
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, TextIO

from parakh_mcp.config import McpSettings, load_mcp_settings
from parakh_mcp.web import HOST

from .agent import run_agent
from .config import Settings, load_settings
from .debug import Traced, _on_step
from .mcp_client import Ask, mcp_tools
from .ports import LanguageModel
from .prep_fake import PREP_PAGE, PREP_PROFILE, PrepScriptedLlm
from .prep_prompt import PREP_REQUEST, prep_system_prompt
from .privacy import describe, mask
from .providers import create_llm, has_key, key_name
from .registry import Registry
from .tools import RunState, create_tools
from .tools.profile import normalize_profile

NATIVE_TOOLS = ("get_job_page", "get_my_profile", "match_skills")
MOST_CALLS = 12
LOGS = Path(__file__).resolve().parent.parent / "logs"


class RunLog:
    """One JSON object a line: each model request and reply, each tool call
    and result. Everything is masked, and with a private resume only the
    job, tool names and sizes are written (ADR 0018)."""

    def __init__(self, out: TextIO, private: bool, clock: Callable[[], str]) -> None:
        self.out, self.private, self.clock, self.shown = out, private, clock, 0

    def write(self, event: dict) -> None:
        self.out.write(mask(json.dumps({"at": self.clock(), **event}, ensure_ascii=False)) + "\n")
        self.out.flush()

    def wrap(self, llm: LanguageModel) -> LanguageModel:
        log = self

        class Logged:
            async def chat(self, messages: list, tools: list) -> dict:
                new = messages[log.shown :]
                log.write(
                    {"type": "request", "sent": len(messages), "new": describe(new, messages) if log.private else new}
                )
                log.shown = len(messages)
                reply = await llm.chat(messages, tools)
                log.write({"type": "reply", "message": describe([reply], messages) if log.private else reply})
                return reply

        return Logged()

    def on_step(self, event: dict) -> None:
        if event["type"] in ("tool_call", "tool_result", "final", "error", "step_limit"):
            kept = {key: value for key, value in event.items() if key != "message"}
            if self.private and event["type"] == "tool_result":
                kept["result"] = {"ok": event["result"].get("ok"), "code": event["result"].get("code")}
            if self.private and event["type"] in ("tool_call", "final"):
                kept.pop("arguments", None)
                kept.pop("answer", None)
            self.write(kept)


async def terminal_ask(message: str) -> bool:
    """The person answers, never the model."""
    answer = await asyncio.to_thread(input, f"\n[Parakh Prep asks] {message} [y/N] ")
    return answer.strip().lower() in ("y", "yes")


async def run_prep(
    *,
    page: dict,
    profile: dict,
    llm: LanguageModel,
    target: Any,
    token: str | None,
    ask: Ask,
    request: str = PREP_REQUEST,
    today: date,
    on_step: Callable[[dict], None] = lambda event: None,
) -> dict:
    state = RunState()
    native = [
        tool
        for tool in create_tools(
            page=page, profile=normalize_profile(profile), now=lambda: datetime.now(UTC), state=state
        )
        if tool.name in NATIVE_TOOLS
    ]
    async with mcp_tools(target, ask=ask, token=token, taken={tool.name for tool in native}) as remote:
        return await run_agent(
            llm=llm,
            registry=Registry(native + remote),
            system=prep_system_prompt(today),
            user_request=request,
            max_steps=MOST_CALLS,
            on_step=on_step,
        )


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m parakh.prep", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--fake", action="store_true")
    parser.add_argument("--pdb", action="store_true")
    parser.add_argument("--job", type=Path)
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--reader", action="store_true")
    parser.add_argument("--ask")
    parser.add_argument("--log", type=Path)
    return parser


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


async def main(
    argv: list[str],
    settings: Settings,
    mcp: McpSettings,
    *,
    target: Any = None,
    ask: Ask = terminal_ask,
    today: date | None = None,
) -> int:
    args = _parser().parse_args(argv)
    if not args.fake and not has_key(settings):
        print(f"Set {key_name(settings)} in server/.env, or add --fake.")
        return 1
    token = mcp.reader_token if args.reader else mcp.editor_token
    if target is None and not token:
        print(
            "Set PARAKH_MCP_EDITOR_TOKEN and PARAKH_MCP_READER_TOKEN in server/.env (python -m parakh_mcp --new-tokens)."
        )
        return 1

    page, profile = dict(PREP_PAGE), dict(PREP_PROFILE)
    if args.job:
        page["text"] = args.job.read_text(encoding="utf-8")
    if args.resume:
        profile["resumeText"] = args.resume.read_text(encoding="utf-8")
    private = args.resume is not None

    log_path = args.log or LOGS / f"prep-{datetime.now(UTC):%Y%m%d-%H%M%S}.jsonl"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("w", encoding="utf-8") as out:
        log = RunLog(out, private, _now)
        llm = PrepScriptedLlm() if args.fake else create_llm(settings)
        log.write(
            {
                "type": "start",
                "model": "scripted" if args.fake else settings.provider,
                "role": "reader" if args.reader else "editor",
            }
        )

        def on_step(event: dict) -> None:
            _on_step(event, private)
            log.on_step(event)

        try:
            result = await run_prep(
                page=page,
                profile=profile,
                llm=Traced(log.wrap(llm), args.pdb, private),
                target=target or f"http://{HOST}:{mcp.port}/mcp",
                token=token,
                ask=ask,
                request=args.ask or PREP_REQUEST,
                today=today or date.today(),
                on_step=on_step,
            )
        except Exception as error:  # the server is not running, or refused the token
            log.write({"type": "error", "error": type(error).__name__})
            print(
                f"Could not reach the Parakh Prep server ({type(error).__name__}). Start it with: python -m parakh_mcp"
            )
            return 1

    print(f"\n=== Run ended: {result['status']} ===")
    print(result.get("error") or ("" if private else result.get("answer")) or "")
    print(f"Log: {log_path}")
    return 0 if result["status"] == "done" else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main(sys.argv[1:], load_settings(), load_mcp_settings())))
