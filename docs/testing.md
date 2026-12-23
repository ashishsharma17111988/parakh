# Testing

## Layers

| Layer | Tool | What it covers |
| --- | --- | --- |
| Extension unit | `node --test` | Server client, remote review, run controller, vault, tracker |
| Server | `pytest` in `server/` | Agent loop, tools, queue, API, OpenAI client with a fake network, and the contract example |
| Static | `node --test` | No `innerHTML`, no network calls outside `src/ports/agent-server.js`, permissions match the allow list, every tool has a complete descriptor |
| End to end | Playwright | Loading the extension, running the agent on fixture job pages, popup behaviour |

## Rules

- Every change ships with tests. Logic gets unit tests. Anything a person does in the browser gets an end to end test.
- The real OpenAI API is never called in tests. Server tests use a scripted fake model. End to end tests answer for the server with `contract/review-example.json`. A test cannot click the toolbar icon, so the review test runs a copy of the extension that may already read the fixture page. Check that by hand before a release.
- Fixture job pages live in `tests/e2e/fixtures/` and are written by hand. One of them carries a planted instruction to prove the score stays code driven.
- Run `npm test`, `npm run lint` and `pytest` before every commit. CI runs them plus the end to end suite on every PR.
- Scripts must run on Windows without bash or python.

## What a scripted run looks like

A scripted fake model is a list of replies. The server test feeds it to the loop and asserts on the tool calls made, the score, and the exact message history sent on each call. The last one is the assignment's key requirement, so it has its own test.
