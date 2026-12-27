"""Run one review in the terminal and watch every model call.

    python -m parakh.debug --fake --pdb

--fake   scripted replies for the sample job: free, no key, offline
--pdb    stop in pdb before every model call
--job    a text file with the job (a sample job if left out)
--resume a text file with your resume (a sample resume if left out). Only the job,
         tool names and sizes are printed then
--skills "Node, SQL"
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

from .config import Settings, load_settings
from .fake import SAMPLE_PAGE, SAMPLE_PROFILE, ScriptedLlm, sample_replies
from .ports import LanguageModel
from .privacy import describe
from .providers import create_llm, has_key, key_name
from .review import run_review


def _show(title: str, value: object) -> None:
    print(f"{title}\n{json.dumps(value, indent=2)}")


class Traced:
    """Prints each request and reply. Put breakpoints in chat(). With your own
    resume (private) only the job, tool names and sizes are printed."""

    def __init__(self, llm: LanguageModel, stop: bool, private: bool = False) -> None:
        self.llm, self.stop, self.private, self.number, self.shown = llm, stop, private, 0, 0

    async def chat(self, messages: list, tools: list) -> dict:
        self.number += 1
        print(f"\n=== Model call {self.number}: sending {len(messages)} messages ===")
        # Earlier messages go out again every time. Only the new ones are printed.
        new = messages[self.shown :]
        if self.private:
            print(f"New since the last call:\n{describe(new, messages)}")
        else:
            _show("New since the last call:", new)
        self.shown = len(messages)
        if self.stop:
            breakpoint()  # type c and Enter to send this call
        reply = await self.llm.chat(messages, tools)
        if self.private:
            print(f"--- Reply {self.number} ---\n{describe([reply], messages)}")
        else:
            _show(f"--- Reply {self.number} ---", reply)
        return reply


def _on_step(event: dict, private: bool = False) -> None:
    if event["type"] == "tool_call":
        print(f"\n> Tool {event['name']} called" + ("" if private else f" with {event['arguments']}"))
    if event["type"] == "tool_result":
        if private:
            print(f"< Tool {event['name']} {'returned' if event['result']['ok'] else 'failed'}")
        else:
            _show(f"< Tool {event['name']} returned", event["result"])


async def main(argv: list[str], settings: Settings) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m parakh.debug", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--fake", action="store_true")
    parser.add_argument("--pdb", action="store_true")
    parser.add_argument("--job", type=Path)
    parser.add_argument("--resume", type=Path)
    parser.add_argument("--skills")
    args = parser.parse_args(argv)

    if not args.fake and not has_key(settings):
        print(f"Set {key_name(settings)} in server/.env, or add --fake.")
        return 1

    page, profile = dict(SAMPLE_PAGE), dict(SAMPLE_PROFILE)
    if args.job:
        page["text"] = args.job.read_text(encoding="utf-8")
    if args.resume:
        profile["resumeText"] = args.resume.read_text(encoding="utf-8")
    if args.skills:
        profile["skills"] = args.skills.split(",")

    llm = ScriptedLlm(sample_replies()) if args.fake else create_llm(settings)
    private = args.resume is not None
    result = await run_review(
        page=page,
        profile=profile,
        llm=Traced(llm, args.pdb, private),
        on_step=lambda event: _on_step(event, private),
    )

    print(f"\n=== Run ended: {result['status']} ===")
    print(result.get("error") or ("" if private else result.get("answer")) or "")
    if result["match"]:
        print(f"Score from match_skills (the one the popup would show): {result['match']['score']}")
    return 0 if result["status"] == "done" else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main(sys.argv[1:], load_settings())))
