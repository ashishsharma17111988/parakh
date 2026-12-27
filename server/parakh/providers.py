"""Picks the model service the settings name. Claude has its own client. The
rest speak the OpenAI chat API."""

from dataclasses import dataclass, field, replace
from typing import Any
from urllib.parse import urlsplit

from .claude import ClaudeClient
from .config import Settings
from .llm import CompatibleClient, HostedClient, OpenAiClient
from .ports import LanguageModel


@dataclass(frozen=True)
class Hosted:
    """A service with the OpenAI chat API, named so the user need not type its address."""

    service: str
    base_url: str
    model: str = ""  # used when the user names none. Empty means they must
    extra_body: dict = field(default_factory=dict)


# Grok and Gemini think at length unless told not to, and thinking is billed.
LESS_THINKING = {"reasoning_effort": "low"}
HOSTED = {
    "grok": Hosted("Grok", "https://api.grok.com/v1", "grok-4.7", LESS_THINKING),
    "gemini": Hosted(
        "Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-3.8-flash", LESS_THINKING
    ),
    "openrouter": Hosted("OpenRouter", "https://openrouter.ai/api/v1"),
}
PROVIDERS = ("openai", "claude", *HOSTED, "ollama", "compatible")
OLLAMA_URL = "http://localhost:11434/v1"
THIS_COMPUTER = ("localhost", "127.0.0.1", "::1")


def key_name(settings: Settings) -> str:
    if settings.provider in HOSTED:
        return "PARAKH_API_KEY"
    return "ANTHROPIC_API_KEY" if settings.provider == "claude" else "OPENAI_API_KEY"


def has_key(settings: Settings) -> bool:
    """False only when the chosen service cannot work without a key that is missing."""
    if settings.provider == "claude":
        return bool(settings.anthropic_api_key)
    if settings.provider == "openai":
        return bool(settings.openai_api_key)
    if settings.provider in HOSTED:
        return bool(settings.api_key)
    return True


def _hosted(settings: Settings, log_messages: bool) -> HostedClient:
    # The address is always the listed one. PARAKH_BASE_URL is not used here.
    hosted = HOSTED[settings.provider]
    model = settings.model or hosted.model
    if not model:
        raise ValueError(f"Choose a model for {hosted.service} in Parakh settings, or PARAKH_MODEL in server/.env.")
    return HostedClient(
        settings.api_key,
        service=hosted.service,
        base_url=hosted.base_url,
        model=model,
        extra_body=hosted.extra_body,
        log_messages=log_messages,
    )


def _compatible(settings: Settings, log_messages: bool) -> CompatibleClient:
    base_url = settings.base_url or (OLLAMA_URL if settings.provider == "ollama" else "")
    if not base_url or not settings.model:
        raise ValueError("Set PARAKH_MODEL, and PARAKH_BASE_URL unless the provider is ollama, in server/.env.")
    address = urlsplit(base_url)
    local = address.hostname in THIS_COMPUTER
    if address.scheme != "https" and not (address.scheme == "http" and local):
        raise ValueError("PARAKH_BASE_URL must start with https:// unless the service is on this computer.")
    # Only PARAKH_API_KEY goes here, never the OpenAI or Anthropic key.
    return CompatibleClient(settings.api_key, base_url=base_url, model=settings.model, log_messages=log_messages)


def settings_for(settings: Settings, choice: dict[str, Any]) -> Settings:
    """The server's settings with the user's choice from the extension on top.
    A key from .env only ever goes to the official service it was written for."""
    provider, model, key = choice.get("provider", ""), choice.get("model", ""), choice.get("apiKey") or None
    chosen = replace(settings, provider=provider, base_url="", model="", api_key=None)
    if provider == "openai":
        return replace(chosen, openai_api_key=key or settings.openai_api_key, openai_model=model)
    if provider == "claude":
        return replace(
            chosen, anthropic_api_key=key or settings.anthropic_api_key, claude_model=model or settings.claude_model
        )
    if provider in HOSTED:
        # PARAKH_API_KEY belongs to the service named in .env and to no other.
        from_env = settings.api_key if settings.provider == provider else None
        return replace(chosen, model=model, api_key=key or from_env)
    if provider == "compatible":
        return replace(chosen, base_url=choice.get("baseUrl", ""), model=model, api_key=key)
    return replace(chosen, model=model)


def create_llm(settings: Settings, *, log_messages: bool = False) -> LanguageModel:
    if settings.provider == "claude":
        return ClaudeClient(settings.anthropic_api_key, model=settings.claude_model, log_messages=log_messages)
    if settings.provider == "openai":
        return OpenAiClient(settings.openai_api_key, model=settings.openai_model, log_messages=log_messages)
    if settings.provider in HOSTED:
        return _hosted(settings, log_messages)
    if settings.provider in ("ollama", "compatible"):
        return _compatible(settings, log_messages)
    raise ValueError(f"PARAKH_PROVIDER must be one of {', '.join(PROVIDERS)}, not {settings.provider!r}.")
