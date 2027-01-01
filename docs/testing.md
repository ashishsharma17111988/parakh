# Testing

## Layers

| Layer | Tool | What it covers |
| --- | --- | --- |
| Extension unit | `node --test` | Server client, remote review, run controller, vault, tracker |
| Server | `pytest` in `server/` | Agent loop, tools, queue, API, OpenAI client with a fake network, and the contract example |
| Static | `node --test` | No `innerHTML`, network calls only in `src/ports/agent-server.js` and the browser engine's model client, permissions match the allow list, every tool has a complete descriptor |
| End to end | Playwright | What a person does in the browser: settings, reviews, the tracker, forms, following a job. The server's answers are played by a stub |
| Both sides together | Playwright, `tests/e2e/real-server.spec.js` | The extension against the real Python server, from connecting an AI service to filling a form. Only the AI service is scripted |

## Rules

- Every change ships with tests. Logic gets unit tests. Anything a person does in the browser gets an end to end test.
- The browser engine's tools (`src/engine/tools`) must answer as the server's do. `contract/tool-cases.json` records what the server's tools answer, and both sides test against it. After changing a tool, run `python tests/test_tool_cases.py` in `server/`, then make the same change in the browser engine.
- The loop, the model clients and the registry are held together the same way by `contract/loop-cases.json`, written by `python tests/test_loop_cases.py`: both loops replay one scripted model and must send it the same messages.
- `review.spec.js` runs twice, once on each engine (the two Playwright projects). On the browser engine `tests/helpers/model-stub.js` plays the model service from the same answers. `engine.spec.js` runs only on the browser engine and takes Test connection, skills, details and form filling through it with no server. `npm run test:e2e -- --project "browser engine"` runs only those.
- The list of models in Ollama is held to `contract/ollama-models.json` on both sides.
- Details, skills, resume lines and form planning in the browser engine are held to `contract/drafting-cases.json`, written by `python tests/test_drafting_cases.py` in `server/`.
- To try the browser engine by hand, run `npm run build` and load the `dist` folder with Load unpacked. It is a separate extension from the one loaded from `src`, with its own storage, so set it up again and keep only one of the two switched on. The server is not used and need not run. Pick a service and enter your key under Settings, AI model.
- A real model service is never called in tests. Server tests use a scripted fake model. End to end tests answer for the server with `contract/review-example.json`, or run the real one with `tests/helpers/fake-model.js` behind it. That run overrides the keys in `server/.env`, so it costs nothing. A test cannot click the toolbar icon, so the review test runs a copy of the extension that may already read the fixture page. Check that by hand before a release.
- Fixture job pages live in `tests/e2e/fixtures/` and are written by hand. One of them carries a planted instruction to prove the score stays code driven.
- The Fill box is closed to the page, so Playwright cannot look inside it either. `tests/helpers/launch-extension.js` opens it in the copy the tests load. Pass `sealed` to keep it closed.
- Run the commands in `AGENTS.md` before every commit. CI runs them plus the end to end suite on every PR.
- Scripts must run on Windows without bash or python. `npm run test:e2e` is the exception: `real-server.spec.js` starts the Python server. It uses `server/.venv` when there is one (`server/README.md` sets it up), then `python` on the path, or the one named in `PARAKH_PYTHON`.
- A change to what the extension and the server send each other needs `real-server.spec.js` to cover it. The stubs in the other tests keep giving the old answer.

## What no test covers

Check these by hand before a release:

- A real AI service: whether a real model picks the right skills and writes good answers, and whether each service still accepts our requests.
- Real websites. LinkedIn, Naukri, Ashby and the rest are stood in for by small pages, so a change on their side is not noticed.
- Clicking the toolbar icon and Chrome's own permission prompt. A test cannot reach either.
- Windows. CI runs on Linux.
- How it looks. The tests check words and buttons, not spacing or colours.

## What CI checks

| Check | Extension | Server |
| --- | --- | --- |
| Tests | `node --test`, Playwright | `pytest` |
| Total coverage stays above a minimum | `scripts/coverage.mjs` | `server/pyproject.toml` |
| 90% of new and changed lines are tested | `diff-cover` | `diff-cover` |
| Mistakes and best practices | eslint | ruff, mypy |
| Style | prettier (JavaScript and CSS) | ruff format |

The coverage tables are on the summary page of each CI run. Both minimums sit a little under the real number, so raise them as coverage grows.

The extension's numbers come from the unit tests only. The end to end tests run the page scripts and the service worker, but their coverage is not measured. Those files are listed in `tests/static/coverage.test.js`, and any other module without a unit test fails that check.

## What a scripted run looks like

A scripted fake model is a list of replies. The server test feeds it to the loop and asserts on the tool calls made, the score, and the exact message history sent on each call. The loop depends on that history, so it has its own test.
