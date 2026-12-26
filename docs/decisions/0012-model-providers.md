# 0012: OpenAI or Claude

Status: accepted

## Context

Not everyone has an OpenAI key.

## Decision

The server picks a client from `PARAKH_PROVIDER` (`providers.py`). The loop keeps the OpenAI message shape, and `claude.py` translates at the edge using the official `anthropic` SDK. Claude's default model is `claude-opus-5-6` at low effort, changeable with `PARAKH_CLAUDE_MODEL`, with the server-side fallback on for declined requests. Prompt caching is on, because every step of a review sends the earlier ones again.

## Consequences

The score still comes from code, so it does not depend on the service chosen. Claude keeps its thinking blocks on each assistant message so they can be sent back unchanged. The key stays in `.env` until choosing in settings is designed.

## Added later: Ollama and compatible services

The owner wants any model to work, including local ones. Most services and local runners copy the OpenAI chat API, so `ollama` and `compatible` reuse `llm.py` with their own address, model and key instead of a client each. A plain `http` address is accepted only for this computer. Models without tool calling do not work, because the loop depends on it.

## Added later: Grok, Gemini and OpenRouter

The owner asked for Grok and any other LLM API. These three copy the OpenAI chat API, so each is one entry in the `HOSTED` table in `providers.py` (name, address, default model) and not a client of its own. The address is fixed in code, so a key saved for one of them cannot be sent elsewhere. OpenRouter covers most models with one key. It has no default model, because the choice sets the price.

Grok and Gemini are asked for low reasoning effort to keep reviews cheap. A model that refuses the setting is asked again without it, as with OpenAI. In `.env` they share `PARAKH_API_KEY`, which goes only to the service named in `PARAKH_PROVIDER`.

An API that does not copy OpenAI's would need its own client, as Claude has. Until someone needs one, OpenRouter is the way to reach such a model.
