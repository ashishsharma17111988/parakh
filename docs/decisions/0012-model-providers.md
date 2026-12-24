# 0012: OpenAI or Claude

Status: accepted

## Context

Not everyone has an OpenAI key.

## Decision

The server picks a client from `PARAKH_PROVIDER` (`providers.py`). The loop keeps the OpenAI message shape, and `claude.py` translates at the edge using the official `anthropic` SDK. Claude's default model is `claude-opus-5-6` at low effort, changeable with `PARAKH_CLAUDE_MODEL`, with the server-side fallback on for declined requests. Prompt caching is on, because every step of a review sends the earlier ones again.

## Consequences

The score still comes from code, so it does not depend on the service chosen. Claude keeps its thinking blocks on each assistant message so they can be sent back unchanged. The key stays in `.env` until choosing in settings is designed.
