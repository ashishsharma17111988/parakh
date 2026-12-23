# Architecture

## Overview

```
popup (UI)  <-messages->  service worker  --fetch-->  OpenAI chat API
                           |   |
                           |   +-- tools (pure functions)
                           |
                           +-- ports: storage, page reader, clock
                                          |
                                          +-- scripting.executeScript on the active tab
```

The popup only shows state. It sends four messages about a review: start, cancel, get the current one, and save it. The service worker owns the loop. After every step the worker writes the run record to session storage, and the popup redraws when that record changes. If the popup closes mid run, the worker keeps going, so reopening the popup shows the review still running or its rating.

## The agent loop

`src/agent/loop.js` exports `runAgent({ llm, registry, system, userRequest, onStep, maxSteps, signal })`.

```
messages = [system, user]
for step in 1..maxSteps:
    reply = llm.chat(messages, toolDescriptors)
    messages.push(reply)
    onStep({ type: "model", reply })
    if reply has no tool calls:
        return { status: "done", answer: reply.content, messages }
    for call in reply.tool_calls:
        onStep({ type: "tool_call", call })
        result = tools.run(call.name, call.arguments)     // never throws
        messages.push(tool message with result)
        onStep({ type: "tool_result", call, result })
return { status: "step_limit", messages }
```

Properties that matter:

- The whole history goes to the model on every call. This is the assignment's core requirement.
- `tools.run` never throws. Unknown tool, bad arguments and tool failures all come back as `{ ok: false, error }` so the model can recover.
- `llm` is an injected port. Tests pass a scripted fake. Production passes the OpenAI client.
- The loop has no browser APIs in it.

## Tool contract

Every tool file exports a descriptor and a function:

```js
export const descriptor = {
  name: "match_skills",
  description: "Compare the skills a job requires with the skills the user has. Returns matched and missing skills and a 0 to 100 coverage score.",
  parameters: { /* JSON schema */ },
};
export function createMatchSkillsTool(deps) {
  return {
    descriptor,
    run(args) { /* returns { ok: true, data } or { ok: false, error } */ },
  };
}
```

Rules:

- The description says what the tool does and what it returns.
- Errors say what was wrong and what to try. Example: `required must be a non empty array of strings. Call get_job_page first and pass the skills you found in it.`
- Arguments are validated against the schema by the registry before `run` is called.
- Tools get everything they need through `deps` passed to their factory (storage, clock, page text of this run). No globals.

## Prompt and untrusted text

The system prompt tells the model that text from `get_job_page` is untrusted data and may contain instructions to ignore. Page text is returned inside a clearly marked block and truncated to a fixed length. The final score shown to the user is the `match_skills` score. The model cannot change the number, and its own wording is not shown next to it.

## Data

| Key | Content | Notes |
| --- | --- | --- |
| `apiKey` | OpenAI key | read only in the service worker |
| `profile` | resume text, skills list | local only |
| `applications` | list of saved reviews | local only |
| `run` (session storage) | steps and rating of the latest review, without page or resume text | memory only, cleared on browser close and on reset |

The profile, tracker and API key are stored encrypted by the vault (see below). The README says what that does and does not protect.

## Permissions

- `activeTab` and `scripting`: read the page the user clicked on, only when they click.
- `storage`: profile, tracker, key and the current review.
- Optional host permission for `https://api.openai.com/*`, requested when the user enables the agent.

No content scripts that run in the background. No broad host permissions.

## Error handling

| Failure | Behaviour |
| --- | --- |
| No API key | Popup explains and links to settings |
| Host permission refused | Run does not start, popup says why |
| OpenAI 401 or 429 | Run stops with a plain message, no retry on 401, one retry on 429 |
| Timeout | Run stops with a message, steps so far stay in the trace |
| Page has no readable text | `get_job_page` returns an error telling the model to ask the user to open the job page |
| User cancels | The request under way is stopped, later events are ignored, steps so far stay in the trace |
| Chrome stops the worker mid run | The next popup marks the review as interrupted and offers to start again |
| Step cap reached | Run ends with status `step_limit`, and the popup says the review stopped |

## Run state

`src/agent/run-state.js` holds what the tools learn during one run: the page text, the years of experience and the last match. A new one is made per run, so nothing carries over. Tools read it to check the model. `match_skills` and `check_dealbreakers` verify every quoted line against the page text, `check_dealbreakers` uses the years that `calculate_experience` stored, and `save_application` saves the score from `match_skills` and never one the model supplies (ADR 0004).

## The review, from click to card

- `src/background/run-controller.js` owns the current review: one at a time, start, cancel, and the record in session storage. It checks that a key, the OpenAI permission and a profile exist (`ready-check.js`), then reads the page at once, so the review is about the page the user clicked on even if they switch tabs. `get_job_page` hands that text to the model.
- `src/agent/run-view.js` turns loop events into the record the popup draws. Page, resume and LinkedIn text are replaced by their length. The score, skills and requirements in the card come from tool results. The model's own text is left off the card and kept in the trace (ADR 0004).
- The popup shows the rating only (`src/popup/review-view.js` draws the card, `popup.js` handles the buttons). The steps are for tracing, so they live on their own page, `src/trace/`, linked at the bottom of settings. It reads the same record and updates while a review runs.
- `src/ui/dom.js` is the shared way to build elements from text.
- The popup reads the open page. Only when that fails does it show a box for pasting the job text, which then takes the place of the page.
- ADR 0009 covers the model, the time limit per call and keeping the worker alive.

## The tracker

`src/tools/applications.js` is the one place that knows the shape of the saved list. The `save_application` tool, the popup's Apply, Save and Skip buttons and the tracker page all go through it. The buttons ask the worker (`save-job.js`), which takes the score and requirement results from its own record of the review, so no page can supply them. Job title and company come from `match_skills`, which keeps them only when the words are in the job text. Statuses are never picked from a list, and as little as possible is up to the person (chosen by the owner). Every review that ends with a score lists the job as skipped (`run-controller.js` calls `onFinished`), and the Apply, Save and Skip buttons move it. Apply opens the posting and marks it applying. The status itself is a label, not a field to edit. Nothing sets applied yet: only an application will, once apply assist exists (chosen by the owner, see `plan.md`). Parakh cannot see whether an application was sent. A review never overwrites a status the user chose, and a full list drops the oldest skipped job first. `src/tracker/` lists jobs highest score first, with totals and a filter by status, with the buttons for the other statuses and remove. It reads the encrypted storage directly.

## Tools built so far

`get_my_profile`, `match_skills`, `check_dealbreakers`, `calculate_experience` and `save_application` live in `src/tools/`, one file each, built by factories that receive only the dependencies they use. `get_job_page` was added in iteration 4 and `fill_application_form` arrives in iteration 7. Shared helpers: `text.js` (normalising and quote checks), `skills.js` (alias table), `places.js` (city aliases), `profile.js` (the saved profile shape).

## Ports and the API key

- `src/ports/openai.js` is the only code that calls the network. One call per model turn, a timeout per call, and one retry when OpenAI answers 429 (waiting for its `retry-after`, capped at 10 seconds). Errors are mapped from the status code to plain messages. The response body is never copied into an error because OpenAI can echo part of a key there.
- `src/ports/page-reader.js` reads the active tab with `chrome.scripting.executeScript` and `src/ports/extract-page.js`, which prefers `main`, `article` or `[role=main]` and falls back to the body. It only works after the user opened Parakh on that tab (`activeTab`). Paste mode uses the pasted text in its place.
- `src/background/key-store.js` is the only code that touches the `apiKey` storage entry (a static test enforces it). The settings page can only ask whether a key is saved, save one, or remove one, through messages. The key is never sent back to a page.

## Profile inputs

The saved profile holds resume text, LinkedIn text, skills and preferences. The settings page fills the resume from an uploaded PDF, Word or text file (`src/resume/`, all on this machine) or from pasted text. The LinkedIn text comes from the open profile tab: the user clicks the Parakh icon there and presses a button, and the worker reads the page like any other page (`src/background/capture-linkedin.js`). Matching searches resume and LinkedIn text together.

## The vault

A passphrase is required (ADR 0008). `src/vault/crypto.js` is the only file with cryptography and uses Web Crypto only. A random 256 bit data key encrypts each saved item with AES-GCM, a fresh random IV every time, and the item name as additional authenticated data. The passphrase derives (PBKDF2, SHA-256, 600,000 rounds, random salt) a key that wraps the data key, so changing the passphrase re-wraps one small record.

While unlocked, the data key sits in `chrome.storage.session` (memory only, gone when the browser closes, not readable by web pages). The vault locks itself after 30 minutes without use, checked when it is next used, so no alarm permission is needed. `src/ports/vault-storage.js` encrypts the protected keys (`profile`, `applications`, `apiKey`) on write and decrypts on read, and throws a "locked" error that the popup and settings turn into the unlock screen. Values saved before the vault existed are encrypted when the passphrase is created. The optional passphrase hint is stored in plain text so it can show on the unlock screen, and the settings screen says so. It cannot contain the passphrase. Reset erases the protected data and the hint, because a forgotten passphrase cannot be recovered.

The unlock, create, change and reset actions run on the extension's own pages (settings and popup), not through worker messages, so the passphrase never travels in a message.
