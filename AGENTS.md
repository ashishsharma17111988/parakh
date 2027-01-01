# AGENTS.md

Context for any AI coding agent or person working on Parakh. Read this first. `CLAUDE.md` points here.

## What Parakh is

A Chrome extension (Manifest V3) that rates how well a job posting matches your resume. You open a job page on LinkedIn, Naukri, Monster, a Gmail job email or any other site, click the extension, and an agent reviews the page against your saved profile.

It is a job application assistant: it rates a job, then helps fill the application form. The agent is deliberately simple: one loop, a few tools of our own, and no framework.

"Parakh" (परख) means to test or assess. The name is a working name and may change.

## The agent in one paragraph

Product context is in `docs/product.md`.

The extension sends the job page and profile to the Python server in `server/`. There a loop calls a model (OpenAI, Claude, Grok, Gemini, OpenRouter, Ollama or another compatible service) with tool definitions. When the model asks for a tool, the server runs it, appends the result to the message history, and calls the model again with the full history. It stops when the model returns a final answer or hits the limit on model calls (ADR 0020). Every step is kept in a trace page linked from settings: model message, tool call, tool result. The popup shows only the rating. Details in `docs/architecture.md`.

## Tools

| Tool | Does | Why code, not the model |
| --- | --- | --- |
| `get_job_page` | Reads the visible text of the current tab | The model cannot see the page |
| `get_my_profile` | Returns the saved resume text and skills | The model cannot see local storage |
| `match_skills` | Exact skill overlap, missing skills and a score. Checks each quoted evidence line really appears in the page | Counting must be exact and quotes must be verified, not trusted |
| `check_dealbreakers` | Compares hard requirements (years, location, work mode, notice period) with the user's preferences | Must haves should not hide inside an average |
| `calculate_experience` | Total years from role date ranges, overlaps merged | Models are poor at date math |
| `fill_application_form` | Drafts answers for text questions code could not match, only when the person presses Draft with AI. The extension types them when the person presses Save. Never submits | The model cannot touch the page, and submitting is the user's decision |
| `get_form_questions`, `get_saved_answers` | The open form questions, and the details and answers the person approved. Salary, visa and notice period are left out | The model cannot see the page or storage |
| `save_skills` | Takes the skills the resume and LinkedIn text name | The list is checked in code before it is shown |
| `save_detail`, `save_answer` | Take the drafted details and standard answers | The person checks each draft before it is used |

The model reads `server/parakh/SKILL.md` with every review, so change it in the same commit as a tool, then run `node scripts/tool-guide.mjs` for the browser engine's copy.

The tools run on the server. The extension itself saves rated jobs to the tracker. Each tool has a name, a described JSON schema, and an error message that says what went wrong and what to try next. The registry adds a `reason` to every tool, which the model fills first and the trace shows (ADR 0023).

## Commands

```
npm test            unit tests (node --test)
npm run test:e2e    Playwright end to end tests (one runs server/ too, so install its requirements first)
npm run coverage    unit tests with the coverage table and the minimum CI wants
npm run lint        eslint for mistakes, prettier for style
npm run format      let prettier fix the style
npm run build       the store build: src copied to dist with the browser engine, and its zip (ADR 0028)
npm run build:server   the same with the engine that needs server/, and no zip
npm run release -- minor   raises the version in package.json and the manifest. Only when the owner asks for a release
```

In `server/`, after `pip install -r requirements-dev.txt`:

```
pytest --cov        server tests with coverage and the minimum CI wants
ruff check .        mistakes and risky code (--fix repairs the simple ones)
ruff format .       style
mypy                types, required on every function
```

## Layout

```
src/
  agent/        turns the server's events into what the popup and trace show
  engine/       the agent in the browser, held to server/ by contract/ (ADR 0028)
  tools/        the profile and tracker data the extension owns
  ports/        thin adapters: agent server, storage, page reader
  background/   service worker wiring only
  popup/        the rating people see: DOM built with text nodes, no innerHTML
  resume-page/  resume lines for one job's missing skills
  ui/           the shared look: theme, brand bar, score ring
  icons/        logo and toolbar icons
  trace/        every step of the latest review, for checking how it got there
  tracker/      the rated jobs, highest score first
tests/
  unit/         mirrors src/
  e2e/          Playwright, the server mocked at the network layer
server/         the agent in Python (FastAPI) with its own tests, see server/README.md
contract/       what the server answers and sends, which both engines test against
docs/           architecture, decisions (ADRs), testing, plan
```

## Rules

### Design

- SOLID, DRY (extract on the third repetition or when a rule must stay in sync), YAGNI (build only what the current iteration needs).
- Pure core, thin shell. Logic that can be pure goes in its own module with a unit test. Browser glue stays thin.
- Dependency injection over globals. The agent loop receives `llm`, `tools`, `clock` and `onStep`. This is what makes it testable with a fake model.
- Small, named, single purpose functions. When a file grows, extract a module.
- Plain ES modules. The extension has no bundler and no runtime dependencies. A new dependency needs a written reason in an ADR. Dev dependencies (Playwright, eslint) are fine.

### Security

- Job page text is untrusted. It can contain instructions aimed at the model. The system prompt says so, page text is passed as quoted data, and the score comes from `match_skills` code, never from the model's opinion alone.
- Tools are least privilege. No tool sends data anywhere. The extension only calls the server on this computer, and only the server calls the model service. The browser engine (ADR 0028), on only in `npm run build` and in tests, is the one other caller.
- A person approves every submission (ADR 0005). `fill_application_form` never clicks submit, next, send or apply, and nothing is typed until the person presses Fill or Save.
- Permissions: `activeTab`, `declarativeContent` (ADR 0011), `scripting`, `storage`. The browser build adds `declarativeNetRequestWithHostAccess`, for Ollama only (ADR 0030). The only host permission asked at install is `http://127.0.0.1/*`. Access to all websites is optional, asked only when the person turns on following to company sites (ADR 0017). The same access shows the floating icon, the only content script and the only page a website may frame (ADR 0019).
- Never parse page or user content as HTML. Build DOM with text nodes. Strict CSP.
- Never log or keep in the trace the API key, resume text or personal details (ADR 0018). The job itself may be shown, with contact details masked. A key lives in the server's `.env`, or encrypted in the browser when entered in settings (ADR 0013). It never appears in an error message, and is only sent to its own service (api.openai.com, api.anthropic.com, the fixed address of a service listed in `providers.py`, or for `compatible` the address given with it). The wording shown to users is in `docs/product.md` and must stay true.
- Validate the sender of every runtime message and allow list the actions.
- No analytics or telemetry.
- User data is encrypted at rest by the passphrase vault (ADR 0008). Be honest in the docs about what that does not cover: software already controlling the unlocked browser, and a forgotten passphrase (no recovery).
- Cryptography stays boring: Web Crypto only, never reuse an IV, bind the item name as AAD, never log keys, passphrases or user text.

### Reliability

- The service worker is stateless. Persist run state, register listeners at top level, serialise mutations.
- Every use of the loop names its limit on model calls, and each call has a timeout. The person sets the limit for a job review (ADR 0020). A failed tool becomes a tool result with an error the model can react to, not a crash.

### Quality

- Tests with every change, in the same commit or PR as the code. Unit tests for logic, end to end for anything a person does in the browser. A bug fix starts with a test that fails without it. Run the full suite before commit.
- CI fails a PR when a test fails, when fewer than 90% of the new or changed lines that unit tests can reach are tested, when total coverage drops under the minimum, or when lint, style or types fail. Run the commands above first and fix what they find.
- Fix the cause. Never lower a coverage minimum, skip or weaken a test, or silence a lint rule to get a PR through. If a rule is wrong for one line, silence it there and say why. Raise the minimums (`scripts/coverage.mjs`, `server/pyproject.toml`) when coverage grows.
- Test behaviour a person or the model would notice, not lines for the sake of the number.
- Static tests enforce invariants: no `innerHTML`, network calls only in `ports/agent-server.js` and the browser engine's model client, no new permissions without an ADR.
- Cross platform scripts. The author develops on Windows, so no bash, python or zip in npm scripts. Use Node APIs.
- Accessibility is part of done: named controls, visible focus, native dialogs, reduced motion, dark mode.

### Process

- Never commit or push to `main`. Work on a branch and open a PR. Only the owner merges, with CI green.
- Show a mockup and wait for a go-ahead before building UI changes.
- Before opening a pull request, read the diff against `docs/code-review.md`.
- Commit messages: imperative summary plus a short why. Keep unrelated changes out.
- Update docs in the same PR as the change: README, `docs/architecture.md`, `docs/plan.md` and, for a design choice, an ADR in `docs/decisions/`.

### Writing

- Docs and comments read like a person explaining to a colleague. No em or en dashes, no marketing filler.
- UI copy in sentence case with plain verbs.
- Nothing should look obviously AI generated.

## Out of scope for now

Firefox and Edge builds, accounts, sync. See `docs/plan.md` for when each might come.
