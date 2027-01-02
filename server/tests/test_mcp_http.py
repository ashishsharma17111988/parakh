"""The real thing over HTTP: the server on a free local port, the real token
check and the real dashboard page. Still no model and no internet."""

import asyncio
import socket
import threading
import time
from collections.abc import Iterator
from html.parser import HTMLParser
from pathlib import Path

import httpx
import pytest
import uvicorn

from parakh.mcp_client import mcp_tools
from parakh_mcp import __main__ as cli
from parakh_mcp.config import McpSettings
from parakh_mcp.sample import OfflineSearch

EDITOR_TOKEN = "editor-" + "e" * 30
READER_TOKEN = "reader-" + "r" * 30
DRAFT = {
    "company": "Zomato",
    "role": "Data Engineer",
    "questions": [{"text": "Explain a skewed join.", "sources": []}],
}


class Tags(HTMLParser):
    """The page's own tags. Text inside a script is not read as tags."""

    def __init__(self) -> None:
        super().__init__()
        self.loads: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.loads += [value or "" for name, value in attrs if name in ("src", "href")]


def outside_addresses(html: str) -> list[str]:
    tags = Tags()
    tags.feed(html)
    return tags.loads


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


@pytest.fixture(scope="module")
def running(tmp_path_factory: pytest.TempPathFactory) -> Iterator[McpSettings]:
    settings = McpSettings(
        editor_token=EDITOR_TOKEN,
        reader_token=READER_TOKEN,
        workspace=tmp_path_factory.mktemp("packs"),
        port=free_port(),
    )
    app = cli.build_app(settings, OfflineSearch())
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=settings.port, log_level="error"))  # type: ignore[arg-type]
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.monotonic() + 10
    while not server.started:
        assert time.monotonic() < deadline, "server did not start"
        time.sleep(0.05)
    yield settings
    server.should_exit = True
    thread.join(timeout=10)


def url(settings: McpSettings, path: str = "/mcp") -> str:
    return f"http://127.0.0.1:{settings.port}{path}"


async def yes(_message: str) -> bool:
    return True


def call(settings: McpSettings, token: str, name: str, arguments: dict) -> dict:
    async def go() -> dict:
        async with mcp_tools(url(settings), ask=yes, token=token) as tools:
            return await {tool.name: tool for tool in tools}[name].run(arguments)

    return asyncio.run(go())


def test_the_editor_saves_and_the_page_opens(running: McpSettings) -> None:
    saved = call(running, EDITOR_TOKEN, "prep_create", DRAFT)
    assert saved["ok"] is True
    link = saved["data"]["dashboard"]
    assert link.startswith(url(running, "/dashboard/"))
    page = httpx.get(link, timeout=30)
    assert page.status_code == 200
    assert "default-src 'none'" in page.headers["content-security-policy"]
    assert "frame-ancestors 'none'" in page.headers["content-security-policy"]
    assert page.headers["x-content-type-options"] == "nosniff"
    assert page.headers["cache-control"] == "no-store"
    assert "Parakh Prep by UVAS Solutions" in page.text
    assert outside_addresses(page.text) == []


def test_the_reader_token_cannot_change_anything(running: McpSettings) -> None:
    refused = call(running, READER_TOKEN, "prep_create", DRAFT)
    assert refused["code"] == "forbidden_role"
    assert call(running, READER_TOKEN, "prep_list", {})["ok"] is True


def test_no_token_or_a_wrong_token_is_turned_away(running: McpSettings) -> None:
    for headers in ({}, {"authorization": "Bearer wrong-token"}):
        answer = httpx.post(url(running), json={}, headers={"accept": "application/json", **headers}, timeout=10)
        assert answer.status_code == 401


def test_web_pages_and_other_host_names_are_turned_away(running: McpSettings) -> None:
    bearer = {"authorization": f"Bearer {EDITOR_TOKEN}"}
    from_a_page = httpx.post(url(running), json={}, headers={**bearer, "origin": "https://evil.example"}, timeout=10)
    assert from_a_page.status_code == 403
    rebound = httpx.get(url(running, "/dashboard/" + "0" * 32), headers={"host": "evil.example"}, timeout=10)
    assert rebound.status_code == 421


def test_an_unknown_page_and_a_path_trick_are_not_found(running: McpSettings) -> None:
    assert httpx.get(url(running, "/dashboard/" + "0" * 32), timeout=10).status_code == 404
    assert httpx.get(url(running, "/dashboard/..%2F..%2Fetc%2Fpasswd"), timeout=10).status_code == 404


def test_a_huge_request_is_refused(running: McpSettings) -> None:
    body = b"x" * 400_000
    headers = {"authorization": f"Bearer {EDITOR_TOKEN}", "content-type": "application/json"}
    assert httpx.post(url(running), content=body, headers=headers, timeout=10).status_code == 413


# The command line


def test_new_tokens_are_long_and_different(capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main(["--new-tokens"], McpSettings()) == 0
    lines = capsys.readouterr().out.splitlines()
    values = [line.split("=", 1)[1] for line in lines]
    assert [line.split("=")[0] for line in lines] == ["PARAKH_MCP_EDITOR_TOKEN", "PARAKH_MCP_READER_TOKEN"]
    assert values[0] != values[1]
    assert min(map(len, values)) >= 40


def test_the_server_will_not_start_without_good_tokens(capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main([], McpSettings(editor_token="same" * 8, reader_token="same" * 8)) == 1
    assert "must be different" in capsys.readouterr().out


def test_the_server_starts_with_offline_search(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    started: list[dict] = []
    monkeypatch.setattr(cli.uvicorn, "run", lambda app, **options: started.append(options))
    settings = McpSettings(editor_token=EDITOR_TOKEN, reader_token=READER_TOKEN, workspace=tmp_path)
    assert cli.main(["--offline-search"], settings) == 0
    assert started == [{"host": "127.0.0.1", "port": 8765, "log_level": "warning"}]
    assert "Offline search" in capsys.readouterr().out
    assert cli.main([], settings) == 0
    assert "TAVILY_API_KEY is not set" in capsys.readouterr().out
