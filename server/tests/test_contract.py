"""contract/review-example.json is what the extension's tests replay. It must be
what this server really answers. Each side keeps a copy if they are split.

To rewrite it after a deliberate change: python tests/test_contract.py"""

import asyncio
import json
from datetime import UTC, datetime
from pathlib import Path

from parakh.fake import SAMPLE_PAGE, SAMPLE_PROFILE, ScriptedLlm, sample_replies
from parakh.review import run_review

EXAMPLE = Path(__file__).resolve().parents[2] / "contract" / "review-example.json"


def build():
    events = []
    result = asyncio.run(
        run_review(
            page=SAMPLE_PAGE,
            profile=SAMPLE_PROFILE,
            llm=ScriptedLlm(sample_replies()),
            on_step=events.append,
            now=lambda: datetime(2026, 1, 1, tzinfo=UTC),
            timer=lambda: 0.0,  # real timings would differ on every run
        )
    )
    return {
        "request": {"page": SAMPLE_PAGE, "profile": SAMPLE_PROFILE},
        "response": {
            "id": "example",
            "status": result["status"],
            "events": events,
            "match": result["match"],
            "error": None,
        },
    }


def test_the_example_matches_what_the_server_answers():
    assert json.loads(EXAMPLE.read_text(encoding="utf-8")) == build()


if __name__ == "__main__":
    EXAMPLE.write_text(json.dumps(build(), indent=2) + "\n", encoding="utf-8")
