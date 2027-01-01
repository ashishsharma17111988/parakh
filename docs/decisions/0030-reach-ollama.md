# 0030: Reach Ollama without changing its settings

Date: 2027-01-01. Status: accepted.

## Context

Ollama refuses a request whose `Origin` header names a browser extension, unless the person sets the environment variable `OLLAMA_ORIGINS` and restarts it. Most people who installed Ollama from its website have never set one. The server engine is not an extension, so it is not refused.

## Decision

- In the browser engine, Parakh takes the `Origin` header off its own requests to Ollama with one `declarativeNetRequest` rule. The rule covers requests sent by this extension to `http://localhost:11434` and nothing else.
- The browser build adds the `declarativeNetRequestWithHostAccess` permission. Chrome shows no warning for it, and it works only on addresses the person already allowed. The server build does not have it.
- Settings lists the models already in Ollama that support tools, so nobody types a name. Both engines read the list from Ollama (`contract/ollama-models.json` holds them to the same answer). When it cannot be read, the name can still be typed.

## Consequences

Ollama's check keeps websites from using a person's models. It still does: a website's request is not changed. Choosing Ollama in Parakh is the person's own decision to let Parakh use it.

The rule lasts until Chrome restarts, so it is set before each request to Ollama.

Raising Ollama's context length is still up to the person, because its OpenAI-compatible address has no setting for it. The steps say so.

Ollama also lists cloud models, which do not run on this computer. The note in settings and the privacy policy say that data sent to those leaves it.
