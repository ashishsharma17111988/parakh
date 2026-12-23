# Testing

## Layers

| Layer | Tool | What it covers |
| --- | --- | --- |
| Unit | `node --test` | Agent loop, registry, every tool, prompt builder, OpenAI client against a local fake server |
| Static | `node --test` | No `innerHTML`, no network calls outside `src/ports/openai.js`, permissions match the allow list, every tool has a complete descriptor |
| End to end | Playwright | Loading the extension, running the agent on fixture job pages, popup behaviour |

## Rules

- Every change ships with tests. Logic gets unit tests. Anything a person does in the browser gets an end to end test.
- The real OpenAI API is never called in tests. Unit tests use a scripted fake model. End to end tests intercept the network. A test cannot click the toolbar icon or Chrome's permission prompt, so the review test runs a copy of the extension whose manifest already has those two permissions. Check both by hand before a release.
- Fixture job pages live in `tests/e2e/fixtures/` and are written by hand. One of them carries a planted instruction to prove the score stays code driven.
- Run `npm test` and `npm run lint` before every commit. CI runs both plus the end to end suite on every PR.
- Scripts must run on Windows without bash or python.

## What a scripted run looks like

A scripted fake model is a list of replies. The test feeds it to the loop and then asserts on three things: the tool calls made, the final answer, and the exact message history sent on each call. The last one is the assignment's key requirement, so it has its own test.
