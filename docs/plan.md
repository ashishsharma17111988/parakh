# Plan

Each iteration is one branch and one PR. The owner merges. Status values: planned, in progress, in review, done.

## The goal

Parakh is a job application assistant in a Chrome extension. As the owner put it on 2026-12-24:

1. You upload your resume and add your LinkedIn profile.
2. Parakh collates the details and you check them once.
3. It uses them to fill job application forms. You press Submit.
4. Answers you type that Parakh did not already have go into a question and answer bank, saved only when you agree, and suggested next time.

Rating a job against your resume comes before applying: a free check in the browser, then an AI review only if you ask.

Who it is for, what other tools get wrong and the two phase plan are in `docs/product.md`.

| # | Iteration | Status |
| --- | --- | --- |
| 0 | Plan and context files | done |
| 1 | Project skeleton, tooling, CI | done |
| 2 | Agent core with a fake model | done |
| 3 | Tools: match skills, dealbreakers, experience, profile, save | done |
| 4 | OpenAI client, page reader, settings | done |
| 5 | Popup with live reasoning chain, end to end | done |
| 6 | Tracker and enhancements | done |
| 7 | Apply assist (fills forms, never submits) | done |
| 8 | Polish, docs, release zip | in review |
| 9 | Parakh Prep MCP server (course assignment) | in review |

## 0. Plan and context files

Goal: agree on scope before code. AGENTS.md, CLAUDE.md, architecture, ADRs, testing notes.
Done when: the owner has read the docs and said go.

## 1. Project skeleton, tooling, CI

Goal: an empty extension that loads, with the test and lint commands working on Windows.
Includes: `manifest.json` (MV3), `package.json`, eslint config, `node --test` setup, Playwright setup, GitHub Actions running unit and e2e tests, static invariant tests (no `innerHTML`, no stray network calls, permission allow list).
Done when: the extension loads unpacked and CI is green on a PR.

## 2. Agent core with a fake model

Goal: the loop works and is fully tested without any browser or network.
Includes: `loop.js`, `registry.js` (schema validation, never throws), message types, step cap, scripted fake model for tests.
Tests: multi step run, unknown tool, bad arguments, tool error recovery, step limit, history grows on every call.
Done when: a scripted run with 3 tool calls passes and the test asserts the full history sent on each call.

## 3. Tools

Goal: the pure tools, tested on their own.
Includes: `match_skills` with an alias table (js and javascript, node and nodejs). Each required skill arrives with a short quote from the job text, and the tool checks the quote really appears in the page text read in this run, flagging any that do not. `check_dealbreakers` compares hard requirements (years, location, work mode, notice period) with the user's saved preferences, apart from skills. `calculate_experience` with overlap merging, `get_my_profile`, `save_application`. A test checks that every tool named in the system prompt exists. The tracker reads storage directly, so there is no list tool.
Tests: aliases, case, empty input, overlapping roles, ongoing role ("present"), error messages, descriptor test (every tool has name, description, schema, helpful errors).
Done when: all tool tests pass.

## 4. OpenAI client, page reader, settings

Status: ports and `get_job_page` done (4a). Settings page, resume upload and LinkedIn capture done (4b). Passphrase vault done (4c, ADR 0008): required passphrase, encrypted profile, tracker and key, auto lock after 30 minutes idle or when the browser closes. Paste mode UI arrives with the popup in iteration 5.

Added after the first mockup: resume upload for PDF, Word and text (ADR 0007), and LinkedIn profile text read from the open tab after a click (Parakh never fetches LinkedIn). Settings opens in its own tab. The popup shows a "Use this page as my LinkedIn profile" button only on a linkedin.com/in/ page.

Goal: the real ports.
Includes: OpenAI chat client with timeout and one retry on 429, optional host permission flow, page reader using `activeTab` and `scripting` that extracts main text with a generic fallback, paste mode (job text pasted in the popup is used instead of reading the page), settings page for key, resume, skills and preferences. The key screen uses the wording in `docs/product.md` and the key never reaches logs or error messages.
Mockup first: settings screen.
Done when: a manual run against a real job page returns page text, and the client passes tests against a local fake server.

## 5. Popup and end to end

Status: done. After the first look, the owner moved the steps out of the popup to a trace page linked from settings, and the paste box now shows only when the page cannot be read. Saving a reviewed job from the popup comes with the tracker in iteration 6.

Goal: the whole review path.
Includes: popup that shows each step live (model message, tool call, tool result), final rating card, cancel button, state restored if the popup is reopened.
Mockup first: popup and rating card.
Tests: Playwright with OpenAI mocked, including a planted injection on a fixture job page.
Done when: one click on a fixture page produces a rating with at least 4 model calls shown.

## 6. Tracker and enhancements

Status: done. The tracker and resume suggestions are built.

Added: gap coaching. For each missing skill, the rating card suggests how the user could phrase it in their resume or LinkedIn profile if it is true for them (wording, format, where to place it, ATS friendly). Rules: only suggest for things the user says they have done, label every line "if true", never add skills the user lacks, and keep the score untouched. The card does not show free model text (ADR 0004), so suggestions need their own tool whose fields code can check.

Goal: make it useful day to day.
Includes: tracker list sorted by score, statuses Saved, Applied and Skipped (rated jobs start as Skipped) changed with Apply, Save and Skip buttons, plus Applying until a submission is confirmed, gap fixes (suggested honest resume lines for missing skills). Each enhancement is its own PR if it grows.
Mockup first: tracker.
Done when: two reviewed jobs appear in the tracker and sort correctly.

First-run setup (added after the owner's first local test): a "Get started" list in settings that ticks itself off, saving returns to that list, Your details drafts on the first visit, one of resume or LinkedIn is required, and a LinkedIn profile page offers only to save the profile. After one of the two, the guide ticks that step and still offers the other and Check details. Details are drafted as soon as a resume or LinkedIn text is saved, the guide shows that it is gathering them, and finished steps link to their pages. Preferences tick only for locations, work mode or notice period, because skills fill in by themselves.

Saved reviews and skills: the last rating of a job page is shown again with no model call, with Review again for a fresh one. A missing skill can be added with + (explained on first use, and behind the i button), and a skill that is not in the resume or LinkedIn profile can be removed with ×. The AI review may hint that a missing skill follows from one in the profile, which counts only after +. + and × update the score at once, with no model call. A skill the quick check found and the model left out is added to the review and counts 1 point.

Until Parakh is unlocked, no page shows the Tracker, Resume or Settings menu.

Saving a changed resume or LinkedIn profile picks out the skills it names (`POST /skills`, tools `get_my_profile` and `save_skills`). Skills show as removable buttons.

Sign-up pages: a create-account page offers to fill the saved email, never the password, and after Apply the popup says what it did.

Preferred locations: picked from a built-in list of cities with their state and country, so other spellings such as Gurgaon match and nothing typed leaves the computer.

Applied check: a page that says the application was received, or that you already applied to the job it names, marks the job applied, with Undo. When Parakh cannot tell, the popup and the tracker ask whether you finished.

Parakh on the page: while access to all websites is allowed, a floating icon in the bottom right corner and the toolbar icon both open Parakh as a panel on the page. The panel can be minimized, closed, or moved to its own tab (ADR 0019).

Company sites: with a Follow me switch, asked for when the passphrase is created, at the top of the popup and on the Settings home page, Parakh follows a reviewed job to the company's website and offers to fill the form (ADR 0017). The popup says when you already applied to the job on screen, and a rated job can be marked as already applied. A watched or followed page that says the job takes no more applications marks it Closed, with Undo, by matching common wordings, with no model call. The page is read again for a few seconds, since many career sites fill it in after loading. A rated job can also be marked closed by hand. Opening the popup on a closed job's page shows only that it is closed, with Undo, and no rating or buttons; a LinkedIn posting is matched by its number, whatever tracking is on the link.

## Python server

Status: done (ADR 0010). The loop, tools and model call moved to `server/` and the extension talks to it on this computer.

Resume suggestions: built as their own page, with the draft worded by the server. The same PR added the teal branding and one look across the pages, from the approved mockup.

The toolbar icon lights up on known job sites (ADR 0011).

OpenAI or Claude: the server can use either, chosen in `.env` (ADR 0012). Choosing in settings came next.

Ollama and other OpenAI-compatible services work through the server's `.env` (ADR 0012). The service, model and key can be chosen in settings, which is now a short list with a page for each task (ADR 0013).

Grok, Gemini and OpenRouter have their own entries, so they need only a key, and OpenRouter a model name. Everything else goes under Any other service.

A free check in the browser now comes before the AI review, which runs only when asked (ADR 0014).

The trace page lists the last 10 reviews as a tree, each tool call under the model call that asked for it, with times measured by the server.

## 7. Apply assist

Goal: after a review, the agent prepares the application and the user presses Submit.

Decided on 2026-12-24, and it replaces anything below that says otherwise:

- After a resume or LinkedIn profile is saved, the model drafts your details and a few standard answers, with tool calls, and you check them once.
- An application page offers "Fill this form?". Open questions are drafted when the form asks them, and you edit them.
- New answers go to the question bank when you tick them.
- The separate answer helper and the cover note are dropped.
Includes: a `fill_application_form` tool that fills known fields on the current page and then stops. It never clicks submit, next or send. It returns what it filled and what it could not. Pressing Fill is the approval (see ADR 0005 and 0015). Sensitive fields (salary, visa and sponsorship, notice period, relocation, demographic questions) stay empty unless the user saved an answer for that exact question, and the fill report lists them as needing the user's answer.
Scope: tested on a fixture form only. Real sites come next, one at a time, after reading each site's terms. LinkedIn is the riskiest and comes last, if at all.
Marking applied (chosen by the owner): a job becomes Applied only when an application really goes out: Parakh sees it sent, or the person says so with "I already applied". Until then Apply only opens the posting and shows the job as Applying. After filling, Parakh watches that tab for the user's submit and then marks the job. It will not always see it: a site may submit in steps or without a normal form, or move to another address, where `activeTab` access ends. When it cannot tell, the popup asks "Did you submit this application?" the next time it opens. Jobs applied to without Parakh stay as they were.
Mockup first: approval prompt and fill report.
Tests: tool never triggers a submit control (static and e2e), approval denied means nothing is filled, unknown fields are reported not guessed.
Done when: on the fixture form the agent reviews, asks approval, fills, and the form is still unsubmitted.

Added: remembered answers. On an application form the user presses "Remember my answers". Parakh reads the fields they filled (label, type, value) and shows a checklist. Only ticked items are saved, locally, and the list is editable in settings. Never saved: passwords, card or bank numbers, government ID numbers, one time codes, anything the user does not tick. Later forms are matched by the normalised question text and field type (dropdowns by option text). Sensitive questions (salary, visa, notice period, relocation, demographics) fill only from an answer saved for that exact question. The extension needs one visible place for this: a "Remember my answers" button in the popup on application pages, and a saved answers section in settings, so people can find it without being told. Mockup first: that section and the remember checklist.

Status: "Your details" is built. The model drafts them (`POST /details`), the person checks and saves them. Form filling is built, with a button that stays on the website (ADR 0015), and has been tried on a few real hiring systems. Answers typed on the panel are saved and reused, with a Saved answers settings page. Pressing Save is the consent, so there is no tick list. When Parakh cannot tell, it asks whether you finished the application.

Keys and personal details are now kept out of the trace and the server window (ADR 0018).

AI answers follow one writing style, take what the person typed as their points, say they are AI generated and can be undone (ADR 0015). Not yet tried with a real model.

The model gives its reason before each tool call, and the trace shows it with the whole input and result (ADR 0023).

## 8. Polish, docs, release

Goal: ready for the Chrome Web Store.
Includes: accessibility pass, dark mode, README with screenshots and honest limits, `npm run build` producing a zip, final review of docs for tone.
Done when: an end to end review on real job sites passes and the zip loads cleanly.
Status: version 1.0.0. `npm run build` makes the store build and its zip, and `npm run release` raises the version when the owner asks. The store images are in `docs/store-listing/`. The browser tests cover every main feature, including one run against the real Python server. What they leave for a check by hand is listed in `docs/testing.md`.

## 9. Parakh Prep MCP server

Goal: the agentic AI course's MCP assignment, as a real next step for Parakh users (ADR 0031).
Includes: `server/parakh_mcp` with a web search tool, five tools for prep packs kept as local files, and a Prefab dashboard tool. Editor and reader tokens, approval before a delete, one error envelope. `parakh/mcp_client.py` and `python -m parakh.prep` join it to the agent loop.
Done when: the contract tests pass with no model, one prompt uses all three kinds of tool over HTTP, and the owner has run it with real OpenAI and Tavily keys.
Status: built and tested with a scripted model and made-up search results. The run with real keys and the demo video are next. Later, not in this iteration: an Ask Parakh chat, Gmail alerts and a tracker, Greenhouse boards, Calendar, skill gaps, and the key plan (the user's own key in the free extension, ours in the web app).

## Browser engine

Status: done (ADR 0028). The store build works with no server.

The browser engine does everything the server does when the work starts, including fixes made meanwhile. Fixes already in the extension, such as how forms are read and filled, serve both engines and need no porting.

One PR each, in this order:

| Step | What it brings | How it is checked |
| --- | --- | --- |
| 1 | The server's plain tools in JavaScript: skills, matching, deal breakers, experience, places, job page | Shared cases written from the Python code. CI fails when either side answers differently |
| 2 | Model client (OpenAI compatible services and Claude), agent loop, tool registry, masking of personal details | Both loops replay the same scripted model and must send the same messages |
| 3 | Reviews, the trace and Test connection, and the build switch. The default build stays on the server | The review tests run on both builds |
| 4 | Details, skills and resume lines | Shared cases and both builds |
| 5 | Form planning and drafting | Shared cases and both builds |
| 6 | Permissions, settings wording (mockup first), README, and `npm run build` makes the browser build | The whole Playwright suite on both builds |

Testing: Playwright runs against the server build as it does today and against the browser build. In the browser build the tests play the model service, where today they play the server, so those stubs are rewritten and some expected values may change because the real planning code runs. Real services and real job sites are still checked by hand.

`npm run build` makes the browser build, and `npm run build:server` the other one. In the browser build the settings text, the consent wording and the privacy policy (`privacy-policy.md`) say that data goes straight to the chosen service. The owner has run it with an OpenAI key. The other services have not been tried in it.

## Later

Firefox and Edge builds, Gmail specific extraction, export of the tracker.

Phase 2 (website, accounts, job discovery through legitimate sources) is described in ADR 0006 and starts after the extension is released.

Product ideas to test after release, in this order:
1. Give it to a few people who are job hunting for two weeks and see if they open it daily.
2. Triage mode: score a whole search results page and rank it.
3. India specific details such as notice period, CTC and location.
4. Charging: a hosted option with credits needs a backend that holds the key, login, usage limits and a privacy policy. The OpenAI client sits behind a port, so the loop and tools do not change. Needs its own ADR before any work.

## Open questions

- Popup or side panel. Proposal: popup, since the worker owns the run.
