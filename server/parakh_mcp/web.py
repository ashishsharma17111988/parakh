"""The HTTP side: who may talk to the server at all.

The server listens on 127.0.0.1 only. On top of that, a request must name this
computer in its Host header (so a web page cannot reach it through DNS
rebinding) and must not come from a web page (browsers send Origin on those).
The CLI agent and MCP clients send no Origin."""

from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from fastmcp import FastMCP
from fastmcp.server.auth.providers.jwt import StaticTokenVerifier
from starlette.middleware import Middleware
from starlette.responses import PlainTextResponse
from starlette.types import ASGIApp

from .config import McpSettings
from .server import EDITOR, READER, WRITE_SCOPE

Scope = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[MutableMapping[str, Any]]]
Send = Callable[[MutableMapping[str, Any]], Awaitable[None]]
MAX_BODY_BYTES = 256_000
HOST = "127.0.0.1"


class LocalOnly:
    def __init__(self, app: ASGIApp, *, port: int) -> None:
        self.app = app
        self.hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            headers = {key.decode("latin-1").lower(): value.decode("latin-1") for key, value in scope["headers"]}
            if headers.get("host", "").lower() not in self.hosts:
                await PlainTextResponse("Unknown host.", status_code=421)(scope, receive, send)
                return
            if "origin" in headers:
                await PlainTextResponse("Web pages may not call this server.", status_code=403)(scope, receive, send)
                return
        await self.app(scope, receive, send)


def token_verifier(settings: McpSettings) -> StaticTokenVerifier:
    """Two fixed tokens from server/.env. The editor may change packs, the reader may not."""
    tokens = {
        str(settings.editor_token): {"client_id": EDITOR, "scopes": ["prep:read", WRITE_SCOPE]},
        str(settings.reader_token): {"client_id": READER, "scopes": ["prep:read"]},
    }
    return StaticTokenVerifier(tokens=tokens)


def create_http_app(mcp: FastMCP, port: int) -> Any:
    return mcp.http_app(
        path="/mcp",
        middleware=[Middleware(LocalOnly, port=port)],
        max_request_body_size=MAX_BODY_BYTES,
    )


def dashboard_link(port: int) -> Callable[[str], str]:
    return lambda pack_id: f"http://{HOST}:{port}/dashboard/{pack_id}"
