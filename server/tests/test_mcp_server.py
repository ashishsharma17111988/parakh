"""Contract tests for the Parakh Prep MCP server. No model and no network:
the FastMCP client talks to the server in memory, and search is a fake."""

import asyncio
import json
from pathlib import Path

import pytest
from fastmcp import Client
from fastmcp.client.elicitation import ElicitResult
from mcp.shared.exceptions import MCPError
from mcp.types import InputRequiredResult
from mcp_fakes import DRAFT, TODAY, ZOMATO_REPORTS, FakeSearch, envelope, make_server

from parakh_mcp.search import SourceLedger
from parakh_mcp.server import EDITOR, READER, TOOL_NAMES, PrepService

SEARCH = {"company": "Zomato", "role": "Senior Data Engineer", "round": "Round 1"}


async def say(answer: bool, asked: list[str] | None = None):
    async def handle(message, _type, _params, _context):
        if asked is not None:
            asked.append(message)
        return ElicitResult(action="accept", content={"confirm": True}) if answer else ElicitResult(action="decline")

    return handle


def run(coroutine):
    return asyncio.run(coroutine)


async def created(client: Client, draft: dict = DRAFT) -> dict:
    await client.call_tool("search_interview_reports", SEARCH)
    return envelope(await client.call_tool("prep_create", draft))["data"]["pack"]


def files(folder: Path) -> list[str]:
    return sorted(path.name for path in folder.iterdir()) if folder.exists() else []


def test_lists_seven_tools_with_strict_schemas(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> list:
        async with Client(server) as client:
            return await client.list_tools()

    tools = {tool.name: tool for tool in run(go())}
    assert set(tools) == set(TOOL_NAMES)
    for tool in tools.values():
        assert tool.input_schema["additionalProperties"] is False
        assert tool.description
    assert "resourceUri" in tools["show_prep_dashboard"].meta["ui"]
    assert tools["prep_read"].annotations.read_only_hint is True
    assert tools["prep_create"].annotations.read_only_hint is False
    assert tools["prep_delete"].annotations.destructive_hint is True
    assert tools["prep_read"].input_schema["properties"]["id"]["pattern"] == "^[0-9a-f]{32}$"


def test_a_reader_cannot_create_change_or_delete(tmp_path: Path) -> None:
    editor, _, _ = make_server(tmp_path)
    reader, _, _ = make_server(tmp_path, role=READER)

    async def go() -> list[dict]:
        async with Client(editor) as client:
            pack = await created(client)
        async with Client(reader, elicitation_handler=await say(True)) as client:
            calls = [
                ("prep_create", DRAFT),
                ("prep_update", {"id": pack["id"], "expected_version": 1, "summary": "changed"}),
                ("prep_delete", {"id": pack["id"]}),
            ]
            answers = [envelope(await client.call_tool(name, args, raise_on_error=False)) for name, args in calls]
            answers.append(envelope(await client.call_tool("prep_read", {"id": pack["id"]})))
            return answers

    *refused, still_there = run(go())
    assert [answer["code"] for answer in refused] == ["forbidden_role"] * 3
    assert all(answer["ok"] is False and answer["next_step"] for answer in refused)
    assert still_there["data"]["pack"]["summary"] == DRAFT["summary"]
    assert len(files(tmp_path)) == 1


def test_delete_asks_the_person_and_a_no_keeps_the_pack(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)
    asked: list[str] = []

    async def go() -> dict:
        async with Client(server) as client:
            pack = await created(client)
        async with Client(server, elicitation_handler=await say(False, asked)) as client:
            return envelope(await client.call_tool("prep_delete", {"id": pack["id"]}, raise_on_error=False))

    answer = run(go())
    assert answer["code"] == "approval_declined"
    assert asked == ["Delete the prep pack for Senior Data Engineer at Zomato? This cannot be undone."]
    assert len(files(tmp_path)) == 1


def test_delete_after_a_yes(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> tuple[dict, dict]:
        async with Client(server, elicitation_handler=await say(True)) as client:
            pack = await created(client)
            gone = envelope(await client.call_tool("prep_delete", {"id": pack["id"]}))
            again = envelope(await client.call_tool("prep_read", {"id": pack["id"]}, raise_on_error=False))
            return gone, again

    gone, again = run(go())
    assert gone["ok"] is True
    assert again["code"] == "not_found"
    assert files(tmp_path) == []


def test_a_client_that_cannot_ask_cannot_delete(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> None:
        async with Client(server) as client:
            pack = await created(client)
            await client.call_tool("prep_delete", {"id": pack["id"]})

    with pytest.raises(MCPError, match="elicitation"):
        run(go())
    assert len(files(tmp_path)) == 1


def test_an_answer_sent_without_the_question_is_asked_again(tmp_path: Path) -> None:
    """A client cannot skip the question by sending a yes up front: the second
    round needs the sealed note the first round carried."""
    server, store, fake = make_server(tmp_path)
    service = PrepService(store, fake, SourceLedger(), str, lambda: EDITOR, lambda: TODAY)
    yes = {"confirm_delete": ElicitResult(action="accept", content={"confirm": True})}

    async def go() -> list[object]:
        async with Client(server) as client:
            pack = await created(client)
        return [
            await service.delete(pack["id"], None, yes),
            await service.delete(pack["id"], "delete:" + "0" * 32, yes),
        ]

    assert all(isinstance(answer, InputRequiredResult) for answer in run(go()))
    assert len(files(tmp_path)) == 1


def test_a_stale_version_is_refused(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> tuple[dict, dict]:
        async with Client(server) as client:
            pack = await created(client)
            first = envelope(
                await client.call_tool("prep_update", {"id": pack["id"], "expected_version": 1, "summary": "v2"})
            )
            stale = await client.call_tool(
                "prep_update", {"id": pack["id"], "expected_version": 1, "summary": "v3"}, raise_on_error=False
            )
            return first, envelope(stale)

    first, stale = run(go())
    assert first["data"]["pack"]["version"] == 2
    assert stale["code"] == "version_conflict"
    assert stale["retryable"] is True


def test_two_changes_at_once_cannot_both_win(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> list[dict]:
        async with Client(server) as client:
            pack = await created(client)
            calls = [
                client.call_tool(
                    "prep_update",
                    {"id": pack["id"], "expected_version": 1, "summary": f"writer {n}"},
                    raise_on_error=False,
                )
                for n in range(2)
            ]
            return [envelope(result) for result in await asyncio.gather(*calls)]

    answers = run(go())
    assert sorted(answer["ok"] for answer in answers) == [False, True]
    assert [answer["code"] for answer in answers if not answer["ok"]] == ["version_conflict"]


@pytest.mark.parametrize(
    ("tool", "arguments"),
    [
        ("prep_read", {"id": "../../etc/passwd"}),
        ("prep_read", {"id": "A" * 32}),
        ("prep_create", {**DRAFT, "company": "x" * 81}),
        ("prep_create", {**DRAFT, "questions": [{"text": "Why SQL?"}] * 41}),
        ("prep_create", {**DRAFT, "questions": [{"text": "Why SQL?", "owner": "me"}]}),
        ("prep_create", {**DRAFT, "interview_date": "next Friday"}),
        ("prep_create", {**DRAFT, "admin": True}),
        ("search_interview_reports", {**SEARCH, "max_results": 50}),
        ("prep_update", {"id": "0" * 32, "expected_version": 0}),
    ],
)
def test_bad_arguments_get_invalid_input_and_a_next_step(tmp_path: Path, tool: str, arguments: dict) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool(tool, arguments, raise_on_error=False))

    answer = run(go())
    assert answer["code"] == "invalid_input"
    assert answer["next_step"]
    assert files(tmp_path) == []


def test_an_unknown_tool_names_the_real_ones(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool("rm_rf", {}, raise_on_error=False))

    answer = run(go())
    assert answer["code"] == "unknown_tool"
    assert "prep_create" in answer["next_step"]


def test_only_searched_sources_make_a_question_reported(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)
    draft = {
        **DRAFT,
        "questions": [
            {"text": "Reported once, cited twice", "sources": [ZOMATO_REPORTS[0].url, ZOMATO_REPORTS[0].url + "#top"]},
            {"text": "Made up report", "sources": ["https://example.com/fake"]},
            {"text": "Script address", "sources": ["javascript:alert(1)//aaaa"]},
            {"text": "Plain practice"},
        ],
    }

    async def go() -> dict:
        async with Client(server) as client:
            await client.call_tool("search_interview_reports", SEARCH)
            return envelope(await client.call_tool("prep_create", draft))["data"]

    saved = run(go())
    kinds = [(question["kind"], question["report_count"]) for question in saved["pack"]["questions"]]
    assert kinds == [("reported", 1), ("practice", 0), ("practice", 0), ("practice", 0)]
    assert len(saved["warnings"]) == 2
    assert saved["dashboard"].endswith(saved["pack"]["id"])


def test_without_a_search_nothing_counts_as_reported(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool("prep_create", DRAFT))["data"]

    saved = run(go())
    assert {question["kind"] for question in saved["pack"]["questions"]} == {"practice"}
    assert saved["warnings"]


def test_a_change_keeps_sources_the_pack_already_had(tmp_path: Path) -> None:
    """After a restart the search memory is empty, but a pack's own sources still count."""
    server, _, _ = make_server(tmp_path)
    restarted, _, _ = make_server(tmp_path)

    async def go() -> dict:
        async with Client(server) as client:
            pack = await created(client)
        async with Client(restarted) as client:
            questions = [{"text": q["text"], "sources": q["sources"]} for q in pack["questions"]]
            changed = {"id": pack["id"], "expected_version": 1, "questions": questions}
            return envelope(await client.call_tool("prep_update", changed))["data"]

    saved = run(go())
    assert saved["pack"]["questions"][0]["kind"] == "reported"
    assert saved["warnings"] == []


def test_a_change_with_nothing_in_it_is_refused(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go() -> dict:
        async with Client(server) as client:
            pack = await created(client)
            return envelope(
                await client.call_tool("prep_update", {"id": pack["id"], "expected_version": 1}, raise_on_error=False)
            )

    assert run(go())["code"] == "invalid_input"


def test_search_marks_snippets_untrusted(tmp_path: Path) -> None:
    server, _, fake = make_server(tmp_path)

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool("search_interview_reports", {**SEARCH, "max_results": 1}))

    reports = run(go())["data"]["reports"]
    assert list(reports[0]) == ["title", "url", "untrustedSnippet", "published"]
    assert fake.queries == [('"Zomato" Senior Data Engineer Round 1 interview questions candidate experience', 1)]


def test_no_reports_found_says_what_to_try(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path, search=FakeSearch(reports=[]))

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool("search_interview_reports", SEARCH, raise_on_error=False))

    answer = run(go())
    assert answer["code"] == "no_reports_found"
    assert "practice" in answer["next_step"]


def test_a_search_failure_reaches_the_model_as_it_is(tmp_path: Path) -> None:
    fake = FakeSearch(failure=("rate_limited", "Too many searches at once.", "Wait and try again in a minute."))
    server, _, _ = make_server(tmp_path, search=fake)

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool("search_interview_reports", SEARCH, raise_on_error=False))

    assert run(go()) == {
        "ok": False,
        "code": "rate_limited",
        "message": "Too many searches at once.",
        "next_step": "Wait and try again in a minute.",
        "retryable": True,
    }


def test_the_dashboard_gives_the_model_a_summary_and_the_client_a_prefab_page(tmp_path: Path) -> None:
    server, _, _ = make_server(tmp_path)

    async def go():
        async with Client(server) as client:
            pack = await created(client)
            return pack, await client.call_tool("show_prep_dashboard", {"id": pack["id"]})

    pack, result = run(go())
    assert result.content[0].text == (
        "Dashboard ready for Senior Data Engineer at Zomato: 2 questions, 1 reported by candidates, "
        f"2 focus areas. Open it at http://127.0.0.1:8765/dashboard/{pack['id']}"
    )
    page = result.structured_content
    assert page["$prefab"]["version"]
    assert page["state"]["company"] == "Zomato"
    assert page["state"]["daysLeft"] == "6"
    # Words from the model stay in the state, never in the page's structure.
    assert "Zomato" not in json.dumps(page["view"])


def test_a_crash_inside_a_tool_gives_a_plain_internal_error(tmp_path: Path) -> None:
    server, store, _ = make_server(tmp_path)

    async def broken() -> list:
        raise RuntimeError("disk on fire /home/secret/path")

    store.list = broken  # type: ignore[method-assign]

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool("prep_list", {}, raise_on_error=False))

    answer = run(go())
    assert answer["code"] == "internal_error"
    assert "secret" not in json.dumps(answer)


def test_a_tool_that_runs_out_of_time_says_so(tmp_path: Path) -> None:
    server, store, _ = make_server(tmp_path)

    async def slow() -> list:
        raise TimeoutError

    store.list = slow  # type: ignore[method-assign]

    async def go() -> dict:
        async with Client(server) as client:
            return envelope(await client.call_tool("prep_list", {}, raise_on_error=False))

    answer = run(go())
    assert answer["code"] == "upstream_timeout"
    assert answer["retryable"] is True
