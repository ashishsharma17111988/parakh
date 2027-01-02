"""The MCP server's settings. It reads the same server/.env as the rest of the server."""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

DEFAULT_PORT = 8765
SHORTEST_TOKEN = 24
DEFAULT_WORKSPACE = Path(__file__).resolve().parent.parent / "prep-packs"


@dataclass(frozen=True)
class McpSettings:
    tavily_api_key: str | None = None
    editor_token: str | None = None
    reader_token: str | None = None
    workspace: Path = DEFAULT_WORKSPACE
    port: int = DEFAULT_PORT

    def problem(self) -> str | None:
        """Why the server cannot start safely, or None. A short or shared token
        would let a reader guess or use the editor's rights."""
        names = {"PARAKH_MCP_EDITOR_TOKEN": self.editor_token, "PARAKH_MCP_READER_TOKEN": self.reader_token}
        missing = [name for name, value in names.items() if not value]
        if missing:
            return f"Set {' and '.join(missing)} in server/.env."
        if self.editor_token == self.reader_token:
            return "PARAKH_MCP_EDITOR_TOKEN and PARAKH_MCP_READER_TOKEN must be different."
        if min(len(str(self.editor_token)), len(str(self.reader_token))) < SHORTEST_TOKEN:
            return f"Each token must be at least {SHORTEST_TOKEN} characters long."
        return None


def _port(raw: str) -> int:
    try:
        port = int(raw)
    except ValueError:
        return DEFAULT_PORT
    return port if 1024 <= port <= 65535 else DEFAULT_PORT


def load_mcp_settings() -> McpSettings:
    load_dotenv()
    workspace = os.environ.get("PARAKH_MCP_WORKSPACE", "").strip()
    return McpSettings(
        tavily_api_key=os.environ.get("TAVILY_API_KEY", "").strip() or None,
        editor_token=os.environ.get("PARAKH_MCP_EDITOR_TOKEN", "").strip() or None,
        reader_token=os.environ.get("PARAKH_MCP_READER_TOKEN", "").strip() or None,
        workspace=Path(workspace) if workspace else DEFAULT_WORKSPACE,
        port=_port(os.environ.get("PARAKH_MCP_PORT", "").strip() or str(DEFAULT_PORT)),
    )
