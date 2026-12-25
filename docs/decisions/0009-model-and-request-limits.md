# 0009: Model choice and request limits

Status: accepted

## Context

The client was written for `gpt-4o-mini`. OpenAI shuts that model down on 14 January 2027 and names `gpt-6-luna` as its replacement. On the chat completions API, `gpt-6-luna` accepts function tools only when `reasoning_effort` is `none`.

Chrome also stops an extension service worker when a request takes more than 30 seconds to answer, and when the worker sits idle for 30 seconds.

## Update, 2026-12-25

`gpt-6-luna` is now the default. A person can enter another OpenAI model in settings. If that model refuses `reasoning_effort`, the request is sent once more without it.

## Decision

- Use `gpt-6-luna` with `reasoning_effort: "none"`. The agent loop and its message history stay as they are.
- Give each model call 25 seconds, so the user sees Parakh's own message and not a worker that vanished.
- While a review runs, call a harmless extension API every 20 seconds to keep the worker alive. It stops when the review ends.
- If Chrome stops the worker anyway, the saved record is marked as interrupted the next time the popup opens.

## Consequences

- At the listed prices on 23 December 2026 (0.10 USD per million input tokens, 0.50 USD per million output tokens) a typical review of about six calls should cost less than one US cent. This is an estimate, not a measurement.
- Using reasoning together with tools would mean moving to the Responses API. That changes how history is sent, so it needs its own decision.
- There is no model setting. Changing the model means changing one line in `src/ports/openai.js`.

## Sources

- https://developers.openai.com/api/docs/deprecations
- https://developers.openai.com/api/docs/models/gpt-6-luna
- https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle
