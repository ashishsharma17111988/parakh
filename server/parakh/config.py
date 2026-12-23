"""The only place that reads the environment."""

import os
from dataclasses import dataclass

from dotenv import load_dotenv


@dataclass(frozen=True)
class Settings:
    openai_api_key: str | None = None
    log_llm: bool = False
    workers: int = 2
    max_waiting: int = 20


def load_settings():
    load_dotenv()
    return Settings(openai_api_key=os.environ.get("OPENAI_API_KEY"), log_llm=os.environ.get("PARAKH_LOG_LLM") == "1")
