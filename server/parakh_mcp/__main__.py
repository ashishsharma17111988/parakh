"""Start the Parakh Prep MCP server on this computer.

python -m parakh_mcp              serve on http://127.0.0.1:8765/mcp
python -m parakh_mcp --new-tokens print two fresh tokens for server/.env
"""

import argparse
import secrets
import sys

import httpx
import uvicorn

from .config import McpSettings, load_mcp_settings
from .sample import OfflineSearch
from .search import Search, SourceLedger, TavilySearch
from .server import create_server, quiet_library_logs
from .store import PrepStore
from .web import HOST, create_http_app, dashboard_link, token_verifier


def new_tokens() -> str:
    return "\n".join(
        [
            f"PARAKH_MCP_EDITOR_TOKEN={secrets.token_urlsafe(32)}",
            f"PARAKH_MCP_READER_TOKEN={secrets.token_urlsafe(32)}",
        ]
    )


def build_app(settings: McpSettings, search: Search) -> object:
    server = create_server(
        store=PrepStore(settings.workspace),
        search=search,
        ledger=SourceLedger(),
        dashboard_link=dashboard_link(settings.port),
        auth=token_verifier(settings),
    )
    return create_http_app(server, settings.port)


def main(argv: list[str], settings: McpSettings) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m parakh_mcp", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--new-tokens", action="store_true", help="print two fresh tokens and stop")
    parser.add_argument("--offline-search", action="store_true", help="answer searches from fixed sample reports")
    args = parser.parse_args(argv)
    if args.new_tokens:
        print(new_tokens())
        return 0
    problem = settings.problem()
    if problem:
        print(f"{problem} Make new tokens with: python -m parakh_mcp --new-tokens")
        return 1
    search: Search = (
        OfflineSearch() if args.offline_search else TavilySearch(settings.tavily_api_key, httpx.AsyncClient())
    )
    if args.offline_search:
        print("Offline search: every search returns the same made-up sample reports.")
    elif not settings.tavily_api_key:
        print("TAVILY_API_KEY is not set, so search_interview_reports will tell the model search is not set up.")
    quiet_library_logs()
    print(f"Parakh Prep MCP server on http://{HOST}:{settings.port}/mcp. Packs are kept in {settings.workspace}")
    uvicorn.run(build_app(settings, search), host=HOST, port=settings.port, log_level="warning")  # type: ignore[arg-type]
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:], load_mcp_settings()))
