"""The only place that reads the environment."""

import os
from dataclasses import dataclass

from dotenv import load_dotenv

from .claude import MODEL as CLAUDE_MODEL


@dataclass(frozen=True)
class Settings:
    openai_api_key: str | None = None
    anthropic_api_key: str | None = None
    provider: str = "openai"
    claude_model: str = CLAUDE_MODEL
    openai_model: str = ""  # chosen in the extension's settings
    base_url: str = ""
    model: str = ""
    api_key: str | None = None
    log_llm: bool = False
    workers: int = 2
    max_waiting: int = 20


def load_settings() -> Settings:
    load_dotenv()
    return Settings(
        openai_api_key=os.environ.get("OPENAI_API_KEY"),
        anthropic_api_key=os.environ.get("ANTHROPIC_API_KEY"),
        provider=os.environ.get("PARAKH_PROVIDER", "").strip().lower() or "openai",
        claude_model=os.environ.get("PARAKH_CLAUDE_MODEL", "").strip() or CLAUDE_MODEL,
        base_url=os.environ.get("PARAKH_BASE_URL", "").strip(),
        model=os.environ.get("PARAKH_MODEL", "").strip(),
        api_key=os.environ.get("PARAKH_API_KEY", "").strip() or None,
        log_llm=os.environ.get("PARAKH_LOG_LLM") == "1",
    )
