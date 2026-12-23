"""Picks the model service the settings name. A new one, such as a local model,
is a client with chat(messages, tools) and one more line here."""

from .claude import ClaudeClient
from .llm import OpenAiClient

PROVIDERS = ("openai", "claude")


def key_name(settings):
    return "ANTHROPIC_API_KEY" if settings.provider == "claude" else "OPENAI_API_KEY"


def has_key(settings):
    return bool(settings.anthropic_api_key if settings.provider == "claude" else settings.openai_api_key)


def create_llm(settings, *, log_messages=False):
    if settings.provider == "claude":
        return ClaudeClient(settings.anthropic_api_key, model=settings.claude_model, log_messages=log_messages)
    if settings.provider == "openai":
        return OpenAiClient(settings.openai_api_key, log_messages=log_messages)
    raise ValueError(f"PARAKH_PROVIDER must be one of {', '.join(PROVIDERS)}, not {settings.provider!r}.")
