# Debugging the agent

Two ways to watch the loop: in a terminal with no browser, or inside Chrome with the real extension.

## In a terminal

`scripts/debug-agent.mjs` runs the same loop, tools, prompt and OpenAI client as the extension. It prints each model call (the messages that are new since the last one), each reply, each tool call and its result, then the score.

Start without a key. The replies are scripted, so it is free and always the same:

```
node scripts/debug-agent.mjs --fake --step
```

With the real model, in Windows PowerShell:

```
$env:OPENAI_API_KEY = "paste your key here"
node scripts/debug-agent.mjs --step
```

`--step` waits for Enter before each model call. `--job job.txt`, `--resume resume.txt` and `--skills "Node, SQL"` review your own job with your own profile. The key is never printed. Your resume and the job text are, so think before sharing the output.

## Breakpoints

This is the JavaScript version of `pdb`. In VS Code, open the project, click left of a line number in `src/agent/loop.js`, choose Terminal, then New JavaScript Debug Terminal, and run either command above without `--step`. Execution stops on your line and you can read `messages`, `reply` and `result`.

Without VS Code:

```
node inspect scripts/debug-agent.mjs --fake
```

At the prompt, `sb("src/agent/loop.js", 41)` sets a breakpoint (pick your line), `c` continues, `n` runs the next line, `s` steps into a function and `repl` lets you print variables.

Good places to stop: the `llm.chat` call in `src/agent/loop.js`, the line after it, and `registry.run`.

## In Chrome

1. Open `chrome://extensions` and press the "service worker" link on the Parakh card.
2. In the Sources tab, open `agent/loop.js` and set a breakpoint.
3. Run a review from the popup.

The Network tab of the same window shows each request to OpenAI and its raw response. The request headers there include your key, so do not share a screenshot of them.

The trace page, linked at the bottom of settings, shows the same steps without any tools.

## Tests for the repeated calls

`npm test` checks that each model call carries the whole history (`tests/unit/agent/`) and that the debug runner prints every call (`tests/unit/scripts/`).
