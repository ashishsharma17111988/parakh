"""Parakh's side of MCP: the adapter that turns MCP tools into Parakh tools,
and the terminal run that joins them to the agent loop. The model is the
scripted one and the server runs in memory, so nothing leaves the machine."""

import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastmcp import FastMCP
from mcp.types import TextContent
from mcp_fakes import TODAY, envelope, make_server

from parakh import prep
from parakh.config import Settings
from parakh.mcp_client import _problem, approval_handler, mcp_tools, to_envelope
from parakh_mcp.config import McpSettings
from parakh_mcp.server import READER, TOOL_NAMES

TOKENS = McpSettings(editor_token="e" * 30, reader_token="r" * 30)


def result(text: str = "", *, error: bool = False, data: object = None) -> SimpleNamespace:
    return SimpleNamespace(content=[TextContent(type="text", text=text)], is_error=error, structured_content=data)


async def yes(_message: str) -> bool:
    return True


async def no(_message: str) -> bool:
    return False


# The adapter


def test_an_error_keeps_the_servers_code_and_next_step() -> None:
    sent = {
        "ok": False,
        "code": "forbidden_role",
        "message": "Read only.",
        "next_step": "Ask an editor.",
        "retryable": False,
    }
    assert to_envelope(result(json.dumps(sent), error=True), False) == {
        "ok": False,
        "error": "Read only.",
        "code": "forbidden_role",
        "message": "Read only.",
        "next_step": "Ask an editor.",
        "retryable": False,
    }


def test_an_error_in_plain_words_still_becomes_an_envelope() -> None:
    answer = to_envelope(result("boom", error=True), False)
    assert answer["code"] == "tool_error"
    assert answer["next_step"]


def test_a_page_tool_gives_the_model_only_its_text() -> None:
    answer = to_envelope(result("Dashboard ready", data={"view": "x" * 100_000}), True)
    assert answer == {"ok": True, "data": {"summary": "Dashboard ready"}}


def test_plain_answers_and_huge_answers() -> None:
    assert to_envelope(result("hello"), False) == {"ok": True, "data": "hello"}
    assert to_envelope(result(data={"ok": True, "data": 1}), False) == {"ok": True, "data": 1}
    assert to_envelope(result(data=[1, 2]), False) == {"ok": True, "data": [1, 2]}
    assert to_envelope(result(data={"big": "x" * 20_000}), False)["code"] == "too_large"


@pytest.mark.parametrize(
    ("words", "code"),
    [
        ("This request needs input the client did not declare support for: elicitation", "approval_unavailable"),
        ("Request timed out", "upstream_timeout"),
        ("Connection refused", "mcp_unreachable"),
    ],
)
def test_calls_that_never_reached_a_tool(words: str, code: str) -> None:
    assert _problem(RuntimeError(words))["code"] == code


def test_the_approval_question_goes_to_the_person() -> None:
    asked: list[str] = []

    async def person(message: str) -> bool:
        asked.append(message)
        return False

    answer = asyncio.run(approval_handler(person)("Delete it?", None, None, None))
    assert answer.action == "decline"
    assert asked == ["Delete it?"]
    assert asyncio.run(approval_handler(yes)("Delete it?", None, None, None)).content == {"confirm": True}


def test_the_server_tools_become_parakh_tools(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> tuple[list[str], dict, dict]:
        async with mcp_tools(server, ask=yes) as tools:
            by_name = {tool.name: tool for tool in tools}
            searched = await by_name["search_interview_reports"].run({"company": "Zomato", "role": "Data Engineer"})
            refused = await by_name["prep_read"].run({"id": "f" * 32})
            return sorted(by_name), searched, refused

    names, searched, refused = asyncio.run(go())
    assert names == sorted(TOOL_NAMES)
    assert searched["ok"] is True
    assert refused["code"] == "not_found"


def test_a_server_tool_may_not_take_a_parakh_tools_name(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> None:
        async with mcp_tools(server, ask=yes, taken={"prep_list"}):
            pass

    with pytest.raises(ValueError, match="prep_list"):
        asyncio.run(go())


def test_a_delete_through_the_adapter_asks_first(tmp_path: Path) -> None:
    server, store, _ = make_server(tmp_path)
    pack = asyncio.run(
        store.create(
            {
                "company": "Zomato",
                "role": "DE",
                "round": "",
                "interview_date": None,
                "summary": "",
                "focus_areas": [],
                "questions": [],
            }
        )
    )

    async def delete(answer) -> dict:
        async with mcp_tools(server, ask=answer) as tools:
            return await {tool.name: tool for tool in tools}["prep_delete"].run({"id": pack.id})

    assert asyncio.run(delete(no))["code"] == "approval_declined"
    assert asyncio.run(delete(yes))["ok"] is True


def test_a_server_that_is_not_running() -> None:
    async def go() -> None:
        async with mcp_tools("http://127.0.0.1:9/mcp", ask=yes):
            pass

    with pytest.raises(Exception):  # noqa: B017, PT011
        asyncio.run(go())


# The terminal run


def lines(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def run_main(argv: list[str], server: FastMCP | None, mcp: McpSettings = TOKENS, ask=yes) -> int:
    return asyncio.run(prep.main(argv, Settings(), mcp, target=server, ask=ask, today=TODAY))


def test_one_prompt_uses_all_three_kinds_of_tool(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    server, store, _ = make_server(tmp_path / "packs")
    log = tmp_path / "run.jsonl"
    assert run_main(["--fake", "--log", str(log)], server) == 0

    calls = [event["name"] for event in lines(log) if event["type"] == "tool_call"]
    assert calls == [
        "get_job_page",
        "get_my_profile",
        "match_skills",
        "search_interview_reports",
        "prep_create",
        "show_prep_dashboard",
    ]
    (pack,) = asyncio.run(store.list())
    assert pack.company == "Zomato"
    kinds = [question.kind for question in pack.questions]
    assert kinds.count("reported") >= 1
    # The script cites one address no search returned; it must be saved as practice.
    assert kinds[-1] == "practice"
    shown = capsys.readouterr().out
    assert "=== Run ended: done ===" in shown
    assert f"/dashboard/{pack.id}" in shown


def test_a_reader_run_is_refused_and_the_model_is_told_why(tmp_path: Path) -> None:
    server, store, _ = make_server(tmp_path / "packs", role=READER)
    log = tmp_path / "run.jsonl"
    run_main(["--fake", "--reader", "--log", str(log)], server)
    results = [event for event in lines(log) if event["type"] == "tool_result" and event["name"] == "prep_create"]
    assert results[0]["result"]["code"] == "forbidden_role"
    assert asyncio.run(store.list()) == []


def test_a_private_resume_stays_out_of_the_log(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    server, _, _ = make_server(tmp_path / "packs")
    resume = tmp_path / "resume.txt"
    resume.write_text("Priya Secretname, priya@example.com, +91 98765 43210", encoding="utf-8")
    job = tmp_path / "job.txt"
    job.write_text("Senior Data Engineer at Zomato. Spark, Kafka, SQL.", encoding="utf-8")
    log = tmp_path / "run.jsonl"
    run_main(["--fake", "--resume", str(resume), "--job", str(job), "--log", str(log)], server)
    written = log.read_text(encoding="utf-8") + capsys.readouterr().out
    for secret in ("Secretname", "priya@example.com", "98765"):
        assert secret not in written


def test_the_run_needs_a_model_key_or_fake(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert run_main(["--log", str(tmp_path / "x.jsonl")], None) == 1
    assert "--fake" in capsys.readouterr().out


def test_the_run_needs_the_tokens(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert run_main(["--fake", "--log", str(tmp_path / "x.jsonl")], None, McpSettings()) == 1
    assert "--new-tokens" in capsys.readouterr().out


def test_the_run_says_how_to_start_a_missing_server(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    dead = McpSettings(editor_token="e" * 30, reader_token="r" * 30, port=9)
    log = tmp_path / "x.jsonl"
    assert run_main(["--fake", "--log", str(log)], None, dead) == 1
    assert "python -m parakh_mcp" in capsys.readouterr().out
    assert lines(log)[-1]["type"] == "error"


def test_terminal_ask(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("builtins.input", lambda _prompt: " Yes ")
    assert asyncio.run(prep.terminal_ask("Delete?")) is True
    monkeypatch.setattr("builtins.input", lambda _prompt: "")
    assert asyncio.run(prep.terminal_ask("Delete?")) is False


def test_envelope_helper_is_the_models_view(tmp_path: Path) -> None:
    assert envelope(result(json.dumps({"ok": True}))) == {"ok": True}
