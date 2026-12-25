"""Picks the model service the settings name. Claude has its own client. The
rest speak the OpenAI chat API."""

from dataclasses import replace
from urllib.parse import urlsplit

from .claude import ClaudeClient
from .llm import CompatibleClient, OpenAiClient

PROVIDERS = ("openai", "claude", "ollama", "compatible")
OLLAMA_URL = "http://localhost:11434/v1"
THIS_COMPUTER = ("localhost", "127.0.0.1", "::1")


def key_name(settings):
    return "ANTHROPIC_API_KEY" if settings.provider == "claude" else "OPENAI_API_KEY"


def has_key(settings):
    """False only when the chosen service cannot work without a key that is missing."""
    if settings.provider == "claude":
        return bool(settings.anthropic_api_key)
    if settings.provider == "openai":
        return bool(settings.openai_api_key)
    return True


def _compatible(settings, log_messages):
    base_url = settings.base_url or (OLLAMA_URL if settings.provider == "ollama" else "")
    if not base_url or not settings.model:
        raise ValueError("Set PARAKH_MODEL, and PARAKH_BASE_URL unless the provider is ollama, in server/.env.")
    address = urlsplit(base_url)
    local = address.hostname in THIS_COMPUTER
    if address.scheme != "https" and not (address.scheme == "http" and local):
        raise ValueError("PARAKH_BASE_URL must start with https:// unless the service is on this computer.")
    # Only PARAKH_API_KEY goes here, never the OpenAI or Anthropic key.
    return CompatibleClient(settings.api_key, base_url=base_url, model=settings.model, log_messages=log_messages)


def settings_for(settings, choice):
    """The server's settings with the user's choice from the extension on top.
    A key from .env only ever goes to the official service it was written for."""
    provider, model, key = choice.get("provider"), choice.get("model", ""), choice.get("apiKey") or None
    chosen = replace(settings, provider=provider, base_url="", model="", api_key=None)
    if provider == "openai":
        return replace(chosen, openai_api_key=key or settings.openai_api_key, openai_model=model)
    if provider == "claude":
        return replace(
            chosen, anthropic_api_key=key or settings.anthropic_api_key, claude_model=model or settings.claude_model
        )
    if provider == "compatible":
        return replace(chosen, base_url=choice.get("baseUrl", ""), model=model, api_key=key)
    return replace(chosen, model=model)


def create_llm(settings, *, log_messages=False):
    if settings.provider == "claude":
        return ClaudeClient(settings.anthropic_api_key, model=settings.claude_model, log_messages=log_messages)
    if settings.provider == "openai":
        return OpenAiClient(settings.openai_api_key, model=settings.openai_model, log_messages=log_messages)
    if settings.provider in ("ollama", "compatible"):
        return _compatible(settings, log_messages)
    raise ValueError(f"PARAKH_PROVIDER must be one of {', '.join(PROVIDERS)}, not {settings.provider!r}.")
