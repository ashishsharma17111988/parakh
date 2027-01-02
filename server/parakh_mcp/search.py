"""Internet search through Tavily. Snippets are untrusted text from the web:
they are cut short, marked as untrusted and never treated as instructions.

The addresses a search returns go into a ledger, so a prep pack can prove its
reported questions came from a real search and not from the model's memory."""

import re
from collections import OrderedDict
from dataclasses import dataclass
from typing import Protocol

import httpx

from .errors import (
    NO_REPORTS_FOUND,
    RATE_LIMITED,
    SEARCH_NOT_CONFIGURED,
    UPSTREAM_ERROR,
    UPSTREAM_TIMEOUT,
    refuse,
)
from .packs import clean, normalize_url

TAVILY_URL = "https://api.tavily.com/search"
SEARCH_TIMEOUT_SECONDS = 15.0
MAX_SNIPPET = 500
MAX_TITLE = 150
MAX_QUERY = 380
_SPACES = re.compile(r"\s+")


@dataclass(frozen=True)
class Report:
    title: str
    url: str
    snippet: str
    published: str | None


class Search(Protocol):
    async def search(self, query: str, max_results: int) -> list[Report]: ...


class SourceLedger:
    """The addresses searches returned, newest kept. Bounded so it cannot grow forever."""

    def __init__(self, limit: int = 1000) -> None:
        self._limit = limit
        self._urls: OrderedDict[str, None] = OrderedDict()

    def add(self, urls: list[str]) -> None:
        for url in urls:
            self._urls.pop(url, None)
            self._urls[url] = None
        while len(self._urls) > self._limit:
            self._urls.popitem(last=False)

    def urls(self) -> set[str]:
        return set(self._urls)


def build_query(company: str, role: str, round_name: str, focus: str) -> str:
    parts = [f'"{company}"', role, round_name, focus, "interview questions candidate experience"]
    return _SPACES.sub(" ", " ".join(part for part in parts if part)).strip()[:MAX_QUERY]


def _short(text: object, limit: int) -> str:
    return _SPACES.sub(" ", clean(str(text or ""))).strip()[:limit]


def parse_reports(body: object) -> list[Report]:
    """Keeps only results with a web address. Anything odd in the reply is dropped, not trusted."""
    results = body.get("results") if isinstance(body, dict) else None
    reports, seen = [], set()
    for item in results if isinstance(results, list) else []:
        if not isinstance(item, dict):
            continue
        url = normalize_url(str(item.get("url") or ""))
        if not url or url in seen:
            continue
        seen.add(url)
        published = item.get("published_date")
        reports.append(
            Report(
                title=_short(item.get("title"), MAX_TITLE) or url,
                url=url,
                snippet=_short(item.get("content"), MAX_SNIPPET),
                published=_short(published, 40) or None if published else None,
            )
        )
    return reports


class TavilySearch:
    def __init__(self, api_key: str | None, client: httpx.AsyncClient) -> None:
        self._key = api_key
        self._client = client

    async def search(self, query: str, max_results: int) -> list[Report]:
        if not self._key:
            refuse(
                SEARCH_NOT_CONFIGURED,
                "Internet search is not set up on this server.",
                "Tell the user to put TAVILY_API_KEY in server/.env and restart the MCP server. "
                "Until then, you can save practice questions without sources.",
            )
        try:
            response = await self._client.post(
                TAVILY_URL,
                json={"query": query, "max_results": max_results, "search_depth": "basic", "include_answer": False},
                headers={"Authorization": f"Bearer {self._key}"},
                timeout=SEARCH_TIMEOUT_SECONDS,
            )
        except httpx.TimeoutException:
            refuse(
                UPSTREAM_TIMEOUT,
                "The search service did not answer in time.",
                "Try the same search once more.",
                retryable=True,
            )
        except httpx.HTTPError:
            refuse(
                UPSTREAM_ERROR,
                "The search service could not be reached.",
                "Check the internet connection, then try again.",
                retryable=True,
            )
        return self._read(response)

    def _read(self, response: httpx.Response) -> list[Report]:
        status = response.status_code
        if status in (401, 403):
            refuse(
                SEARCH_NOT_CONFIGURED,
                "The search service refused the key.",
                "Tell the user to check TAVILY_API_KEY in server/.env and restart the MCP server.",
            )
        if status == 429:
            wait = response.headers.get("retry-after", "")
            after = f" after {wait} seconds" if wait.isdigit() else " in a minute"
            refuse(RATE_LIMITED, "Too many searches at once.", f"Wait and try again{after}.", retryable=True)
        if status in (432, 433):
            refuse(
                RATE_LIMITED,
                "The search plan's limit is used up.",
                "Tell the user to check their Tavily plan. Until then, save practice questions without sources.",
            )
        if status >= 400:
            refuse(
                UPSTREAM_ERROR,
                f"The search service answered with an error ({status}).",
                "Try again with a shorter, plainer search.",
                retryable=status >= 500,
            )
        try:
            return parse_reports(response.json())
        except ValueError:
            refuse(
                UPSTREAM_ERROR, "The search service sent a reply that could not be read.", "Try again.", retryable=True
            )


def no_reports(company: str) -> None:
    refuse(
        NO_REPORTS_FOUND,
        f"No candidate reports were found for {company}.",
        "Try a broader role name, or leave out the round. You can still save practice questions without sources.",
    )
