# 0028. The agent also runs in the browser

Date: 2026-12-29. Status: accepted.

## Context

Someone who installs Parakh from the Chrome Web Store would have to install Python and start the server before anything works (ADR 0010). Hosting the server needs sign-in, HTTPS, rate limits and a store for people's data, none of which exists.

## Decision

Parakh has two engines in one repository, chosen when the extension is built and not by the person using it.

- **Browser engine**, for the store build. The loop, the tools and the model calls run in the extension. Requests go straight to the model service the person chose, with their own key.
- **Server engine**, as today. It stays for development and for hosting later.

Both answer the same calls as `ports/agent-server.js`, so the popup, settings, Fill box and trace page do not know which one is running. They read the same `SKILL.md`.

## Consequences

A change to the agent is made twice. Shared cases that both engines must answer the same way keep them in step, and CI runs both.

`npm run build` makes the browser engine and the zip for the store, so that the wrong build is not uploaded by mistake. `npm run build:server` makes the other one. Loading `src` as it is gives the server engine.

In the browser engine:

- The key has to be entered in settings, where it is stored encrypted (ADR 0013). There is no `.env`.
- The extension asks for access to the chosen service's address. It is optional and asked when the service is chosen. The store build does not ask for `http://127.0.0.1/*` at install. This replaces that part of ADR 0010.
- A second file, the model client, may make network calls.
- The privacy wording changes, since nothing goes to a server of ours. The settings page holds both wordings and takes out the one that does not apply. `docs/privacy-policy.md` covers this engine.
- Ollama refuses requests that name an extension as the sender, so Parakh leaves that out (ADR 0030).
- Chrome stops a service worker whose request gets no answer for 30 seconds. Replies are therefore streamed. A slow local model has to be tried before release.
- Stepping through the agent uses Chrome DevTools, or Node's inspector on a script with a scripted model. `python -m parakh.debug --pdb` still does it for the server engine.
