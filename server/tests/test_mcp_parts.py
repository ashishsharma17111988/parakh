"""The MCP server's parts on their own: the pack rules, the file store, the
search client, the settings and the local-only web guard. No network."""

import asyncio
import json
from datetime import date
from pathlib import Path

import httpx
import pytest
from starlette.applications import Starlette
from starlette.responses import PlainTextResponse
from starlette.routing import Route
from starlette.testclient import TestClient

from parakh_mcp import store as store_module
from parakh_mcp.config import McpSettings, load_mcp_settings
from parakh_mcp.errors import PrepError
from parakh_mcp.packs import QuestionIn, check_date, clean, ground, normalize_url
from parakh_mcp.sample import OfflineSearch
from parakh_mcp.search import SourceLedger, TavilySearch, build_query, parse_reports
from parakh_mcp.store import PrepStore
from parakh_mcp.web import LocalOnly

FIELDS = {
    "company": "Zomato",
    "role": "Data Engineer",
    "round": "",
    "interview_date": None,
    "summary": "",
    "focus_areas": [],
    "questions": [],
}


def code_of(error: pytest.ExceptionInfo[PrepError]) -> str:
    return error.value.failure.code


# Pack rules


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("HTTPS://WWW.Example.com/a?b=1#frag", "https://www.example.com/a?b=1"),
        ("http://example.com", "http://example.com/"),
        ("https://example.com:8443/x", "https://example.com:8443/x"),
        ("javascript:alert(1)", None),
        ("file:///etc/passwd", None),
        ("https://user:pass@example.com/", None),
        ("not a url", None),
    ],
)
def test_normalize_url(raw: str, expected: str | None) -> None:
    assert normalize_url(raw) == expected


def test_clean_strips_characters_that_hide_or_reorder_text() -> None:
    assert clean("Zo\u202emato\x00\u200b\u2066") == "Zomato"
    assert clean("\u0915\u094d\u200d\u0937") == "\u0915\u094d\u200d\u0937"


def test_ground_counts_a_source_once_and_keeps_stored_ones() -> None:
    questions = [
        QuestionIn(text="Reported", sources=["https://a.com/1", "https://A.com/1#x", "https://b.com/2"]),
        QuestionIn(text="Kept from before", sources=["https://old.com/3"]),
    ]
    kept, warnings = ground(questions, {"https://a.com/1"}, {"https://old.com/3"})
    assert [(q.kind, q.sources) for q in kept] == [
        ("reported", ["https://a.com/1"]),
        ("reported", ["https://old.com/3"]),
    ]
    assert len(warnings) == 1
    assert warnings[0].startswith("Question 1: dropped 1 source")


def test_check_date() -> None:
    assert check_date(None) is None
    assert check_date(date(2027, 1, 8)) == "2027-01-08"


# Store


def test_store_round_trip_and_newest_first(tmp_path: Path) -> None:
    ids = iter(["a" * 32, "b" * 32])
    stamps = iter(["2027-01-01T00:00:00Z", "2027-01-02T00:00:00Z", "2027-01-03T00:00:00Z"])
    store = PrepStore(tmp_path, now=lambda: next(stamps), new_id=lambda: next(ids))

    async def go() -> list[str]:
        await store.create(FIELDS)
        await store.create({**FIELDS, "company": "Swiggy"})
        await store.update("a" * 32, 1, {"summary": "newer"})
        return [pack.company for pack in await store.list()]

    assert asyncio.run(go()) == ["Zomato", "Swiggy"]
    assert not list(tmp_path.glob(".tmp-*"))


def test_store_refuses_a_path_that_is_not_an_id(tmp_path: Path) -> None:
    with pytest.raises(PrepError) as error:
        asyncio.run(PrepStore(tmp_path).read("../secret"))
    assert code_of(error) == "invalid_input"


def test_store_reports_a_damaged_file_and_list_skips_it(tmp_path: Path) -> None:
    (tmp_path / ("c" * 32 + ".json")).write_text("{not json", encoding="utf-8")
    (tmp_path / "notes.json").write_text("{}", encoding="utf-8")
    store = PrepStore(tmp_path)
    with pytest.raises(PrepError) as error:
        asyncio.run(store.read("c" * 32))
    assert code_of(error) == "internal_error"
    assert "prep_delete" in error.value.failure.next_step
    assert asyncio.run(store.list()) == []


def test_store_refuses_an_oversized_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    store = PrepStore(tmp_path, new_id=lambda: "d" * 32)
    asyncio.run(store.create(FIELDS))
    monkeypatch.setattr(store_module, "MAX_FILE_BYTES", 10)
    with pytest.raises(PrepError) as error:
        asyncio.run(store.read("d" * 32))
    assert code_of(error) == "internal_error"
    with pytest.raises(PrepError) as error:
        asyncio.run(store.update("d" * 32, 1, {}))
    assert code_of(error) == "internal_error"


def test_store_refuses_to_write_a_pack_that_is_too_big(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(store_module, "MAX_FILE_BYTES", 10)
    with pytest.raises(PrepError) as error:
        asyncio.run(PrepStore(tmp_path).create(FIELDS))
    assert code_of(error) == "too_large"
    assert list(tmp_path.iterdir()) == []


def test_store_has_a_limit_on_packs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(store_module, "MAX_PACKS", 1)
    store = PrepStore(tmp_path)
    asyncio.run(store.create(FIELDS))
    with pytest.raises(PrepError) as error:
        asyncio.run(store.create(FIELDS))
    assert code_of(error) == "too_large"


def test_a_failed_write_leaves_no_half_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(_source: str, _target: object) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(store_module.os, "replace", broken)
    with pytest.raises(OSError, match="disk full"):
        asyncio.run(PrepStore(tmp_path).create(FIELDS))
    assert list(tmp_path.iterdir()) == []


def test_store_delete_of_a_missing_pack(tmp_path: Path) -> None:
    with pytest.raises(PrepError) as error:
        asyncio.run(PrepStore(tmp_path).delete("e" * 32))
    assert code_of(error) == "not_found"


# Search


def tavily(handler: object, key: str | None = "tvly-test") -> TavilySearch:
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))  # type: ignore[arg-type]
    return TavilySearch(key, client)


def search_code(search: TavilySearch) -> tuple[str, str, bool]:
    with pytest.raises(PrepError) as error:
        asyncio.run(search.search("q", 3))
    failure = error.value.failure
    return failure.code, failure.next_step, failure.retryable


def test_tavily_sends_the_key_as_a_header_and_reads_results() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        body = {
            "results": [
                {"title": "A", "url": "https://a.com/1", "content": "x" * 900, "published_date": "2026-10-01"},
                {"title": "dup", "url": "https://A.com/1#y", "content": "same page"},
                {"title": "bad", "url": "ftp://b.com/2", "content": "no"},
                "not a dict",
            ]
        }
        return httpx.Response(200, json=body)

    reports = asyncio.run(tavily(handler).search("zomato", 3))
    assert [report.url for report in reports] == ["https://a.com/1"]
    assert len(reports[0].snippet) == 500
    assert seen[0].headers["authorization"] == "Bearer tvly-test"
    assert json.loads(seen[0].content)["max_results"] == 3
    assert "tvly-test" not in seen[0].url.query.decode()


@pytest.mark.parametrize(
    ("response", "code", "retryable"),
    [
        (httpx.Response(401), "search_not_configured", False),
        (httpx.Response(403), "search_not_configured", False),
        (httpx.Response(429, headers={"retry-after": "12"}), "rate_limited", True),
        (httpx.Response(432), "rate_limited", False),
        (httpx.Response(500), "upstream_error", True),
        (httpx.Response(400), "upstream_error", False),
        (httpx.Response(200, text="<html>"), "upstream_error", True),
    ],
)
def test_tavily_errors_become_envelopes(response: httpx.Response, code: str, retryable: bool) -> None:
    found = search_code(tavily(lambda _request: response))
    assert found[0] == code
    assert found[2] is retryable
    assert found[1]


def test_tavily_rate_limit_says_how_long_to_wait() -> None:
    assert "12 seconds" in search_code(tavily(lambda _r: httpx.Response(429, headers={"retry-after": "12"})))[1]


def test_tavily_timeout_and_network_failure() -> None:
    def slow(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    assert search_code(tavily(slow))[0] == "upstream_timeout"
    assert search_code(tavily(down))[0] == "upstream_error"


def test_tavily_without_a_key_never_calls_out() -> None:
    def fail(_request: httpx.Request) -> httpx.Response:
        raise AssertionError("no call expected")

    code, next_step, _ = search_code(tavily(fail, key=None))
    assert code == "search_not_configured"
    assert "TAVILY_API_KEY" in next_step


def test_parse_reports_of_a_strange_body() -> None:
    assert parse_reports([]) == []
    assert parse_reports({"results": "nope"}) == []


def test_build_query_is_capped_and_plain() -> None:
    assert (
        build_query("Zomato", "Data Engineer", "", "")
        == '"Zomato" Data Engineer interview questions candidate experience'
    )
    assert len(build_query("Z" * 80, "R" * 120, "X" * 60, "F" * 80)) <= 380


def test_the_ledger_forgets_the_oldest() -> None:
    ledger = SourceLedger(limit=2)
    ledger.add(["https://a.com/1", "https://b.com/2"])
    ledger.add(["https://a.com/1", "https://c.com/3"])
    assert ledger.urls() == {"https://a.com/1", "https://c.com/3"}


def test_offline_search_uses_made_up_addresses() -> None:
    reports = asyncio.run(OfflineSearch().search("anything", 2))
    assert len(reports) == 2
    assert all(".invalid/" in report.url for report in reports)


# Settings


def test_settings_from_the_environment(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setattr("parakh_mcp.config.load_dotenv", lambda: None)
    monkeypatch.setenv("TAVILY_API_KEY", " tvly-x ")
    monkeypatch.setenv("PARAKH_MCP_EDITOR_TOKEN", "e" * 30)
    monkeypatch.setenv("PARAKH_MCP_READER_TOKEN", "r" * 30)
    monkeypatch.setenv("PARAKH_MCP_WORKSPACE", str(tmp_path))
    monkeypatch.setenv("PARAKH_MCP_PORT", "80")
    settings = load_mcp_settings()
    assert settings.tavily_api_key == "tvly-x"
    assert settings.workspace == tmp_path
    assert settings.port == 8765
    assert settings.problem() is None
    monkeypatch.setenv("PARAKH_MCP_PORT", "nine")
    assert load_mcp_settings().port == 8765
    monkeypatch.setenv("PARAKH_MCP_PORT", "9000")
    assert load_mcp_settings().port == 9000


@pytest.mark.parametrize(
    ("editor", "reader", "words"),
    [
        (None, "r" * 30, "PARAKH_MCP_EDITOR_TOKEN"),
        ("x" * 30, "x" * 30, "must be different"),
        ("short", "r" * 30, "at least 24"),
    ],
)
def test_settings_refuse_weak_tokens(editor: str | None, reader: str, words: str) -> None:
    assert words in str(McpSettings(editor_token=editor, reader_token=reader).problem())


# Local-only guard


def guarded() -> TestClient:
    app = Starlette(routes=[Route("/", lambda _request: PlainTextResponse("ok"))])
    return TestClient(LocalOnly(app, port=8765), base_url="http://127.0.0.1:8765")  # type: ignore[arg-type]


def test_local_only_lets_a_local_client_in() -> None:
    assert guarded().get("/").text == "ok"
    assert guarded().get("/", headers={"host": "localhost:8765"}).status_code == 200


def test_local_only_refuses_another_host_name() -> None:
    """A page that rebinds its own domain name to 127.0.0.1 still sends its own host name."""
    assert guarded().get("/", headers={"host": "evil.example:8765"}).status_code == 421


def test_local_only_refuses_calls_from_web_pages() -> None:
    assert guarded().get("/", headers={"origin": "https://evil.example"}).status_code == 403
