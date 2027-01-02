# Architecture

## Overview

```
popup (UI)  <-messages->  service worker  --HTTP on 127.0.0.1-->  Parakh server (Python)  -->  model service
                           |                                        |
                           +-- ports: storage, page reader          +-- agent loop, tools, job queue
                                          |
                                          +-- scripting.executeScript on the active tab
```

The popup only shows state. Review this job first runs a free check in the worker, with no model (`tools/quick-check.js`, ADR 0014). Apply, Save and Skip work from it too, and such a job is in the tracker as not scored. Review with AI starts the agent. About that review the popup sends four messages: start, cancel, get the current one, and save it. The service worker sends the review to the server and asks for progress every second (`remote-review.js`). After every step the worker writes the run record to session storage, and the popup redraws when that record changes. If the popup closes mid run, the worker keeps going, so reopening the popup shows the review still running or its rating.

## The agent

The loop, the tools and the model call are in `server/` (ADR 0010). `server/README.md` describes the API between the two, and `contract/review-example.json` is one real answer that both sides test against.

```
messages = [system, user]
for step in 1..limit:                 # set by the person, 10 to start with
    reply = llm.chat(messages, tools)
    messages.append(reply)
    if reply has no tool calls: done
    for call in reply.tool_calls:
        result = tools.run(call.name, call.arguments)     # never raises
        messages.append(tool message with result)
```

The system prompt ends with `server/parakh/SKILL.md`, which says when to call each tool, when not to, and what to pass. A test fails if it and the tools drift apart. It asks the model for several tools in one reply, so a review should need about three calls (ADR 0021). Every tool also takes a `reason` first: one sentence on why the model is calling it. `registry.py` adds it to each tool and takes it out again before the tool runs, and the trace shows it above the result (ADR 0023).

The whole history goes to the model on every call, so each step sees what the earlier ones found. A bad tool call comes back as `{ ok: false, error }` so the model can recover. The system prompt says page text is untrusted. The score shown is the one `match_skills` computed. The model cannot change the number, and its own wording is not shown next to it (ADR 0004). The extension sends along the skill names its quick check found in the posting, and `match_skills` adds any the model left out, each counting 1 point, so a review never shows fewer skills than the free check. A missing skill that follows from one in the profile, such as machine learning from RAG, carries a yellow hint: the model's suggestion when the profile backs it, otherwise a short list of well known pairs in `tools/related.py`. A hint counts only once the person adds the skill with +.

## Data

| Key | Content | Notes |
| --- | --- | --- |
| `profile` | resume text, LinkedIn text, skills, preferences | local only, encrypted |
| `details` | details and standard answers the person approved | local only, encrypted |
| `detailsDraft` | drafted details not yet approved | local only, encrypted |
| `reviews` | the rating card of the last 50 job pages, by address, so reopening one makes no model call | local only, encrypted |
| `applications` | list of saved reviews | local only, encrypted |
| `savedAnswers` | answers typed on a form and saved | local only, encrypted |
| `skillNotes` | what the person wrote about a skill | local only, encrypted |
| `modelChoice` | service, model and key chosen in settings | local only, encrypted |
| `reviewCallLimit` | the most model calls one review may make | local only, encrypted |
| `run`, `trace` (session storage) | latest review and the last 10 finished ones, with the job text but without resume text or personal details (ADR 0018) | memory only, cleared on browser close and on reset |
| `skillsSource` | fingerprint of the text skills were last read from | local only |
| `fillTabs`, `fillAnswers` (session storage) | tabs with the Fill button, and drafts the model already wrote | memory only |

Personal data is stored encrypted by the vault (see below). The README says what that does and does not protect.

## Permissions

- `activeTab` and `scripting`: read the page the user clicked on, only when they click.
- `storage`: everything in the table above.
- `declarativeContent`: light up the icon on job sites (ADR 0011).
- Host permission for `http://127.0.0.1/*`, to reach the server on this computer. Not in the browser build.
- `declarativeNetRequestWithHostAccess`, in the browser build only: reach Ollama without changing its settings (ADR 0030).

- Optional `http://*/*` and `https://*/*`, asked for when the passphrase is created and on the Follow me switch (ADR 0017). `background/follow.js` then acts only on a tab opened from a reviewed job, and `background/floating.js` puts the floating icon (`content/floating.js`) on pages, which frames the popup. The toolbar icon opens the same panel, and the panel can move to a tab of its own (ADR 0019).

No content scripts unless that switch is on. No broad host permissions unless that switch is on.

## Error handling

| Failure | Behaviour |
| --- | --- |
| Server not running | The review ends with a message saying to start it |
| No model key | The review ends with a message saying where to add it |
| Model service answers 401 or 429 | Run stops with a plain message, no retry on 401, one retry on 429 |
| Timeout | Run stops with a message, steps so far stay in the trace |
| Page has no readable text | `get_job_page` returns an error telling the model to ask the user to open the job page |
| User cancels | The server is told to stop, later events are ignored, steps so far stay in the trace |
| Chrome stops the worker mid run | The next popup marks the review as interrupted and offers to start again |
| Limit on model calls reached | Run ends with status `step_limit`. The popup names the limit and links to the setting (ADR 0020) |

## The browser engine

`npm run build` points `ports/agent.js` at `engine/client.js` instead of the server (ADR 0028). Callers see the same calls and the same error sentences. `engine/` holds the loop, the tools, the model clients and one module for each thing the server does: `review.js`, `details.js`, `find-skills.js`, `suggest.js` and `forms.js`. Settings asks the browser for access to the chosen service's address before it tests or saves it, and that build does not ask for `http://127.0.0.1/*`.

## The review, from click to card

- `src/background/run-controller.js` owns the current review: one at a time, start, cancel, and the record in session storage. It checks that a profile exists (`ready-check.js`), then reads the page at once, so the review is about the page the user clicked on even if they switch tabs. On the server, `get_job_page` hands that text to the model.
- `src/agent/run-view.js` turns the server's events into the record the popup draws. Resume and LinkedIn text are replaced by their length, and personal details and keys are hidden (ADR 0018). The job text is kept for the trace. The score, skills and requirements in the card come from tool results. The model's own text is left off the card and kept in the trace (ADR 0004).
- The popup shows the rating only (`src/popup/review-view.js` draws the card, `popup.js` handles the buttons, `job-notices.js` says what became of a job). The steps are for tracing, so they live on their own page, `src/trace/`, linked at the bottom of settings. It reads the same record and updates while a review runs. It also lists the last 10 finished reviews, each tool call under the model call that asked for it, with the time the server measured for every call. The worker keeps that list in session storage, so it is gone when the browser closes and erased on reset.
- `src/ui/dom.js` is the shared way to build elements from text.
- The popup reads the open page. Only when that fails does it show a box for pasting the job text, which then takes the place of the page.
- ADR 0009 covers the model and keeping the worker alive.

## Saved reviews and skills

The last rating of each job page is kept (`tools/saved-reviews.js`), so reopening the page costs no model call, and Review again asks for a fresh one. A missing skill can be added to the profile with +, and one that is not in the resume or LinkedIn text removed with ×. Either press works the score and the skill count out again at once, on this machine and with no model call (`tools/rescore.js`, the same weights as `match_skills`: required 2, preferred 1, not listed by the model 1), and updates the saved review and the tracker. A changed resume or LinkedIn text is read for the skills it names (`POST /skills`, ADR 0016), at once when settings is open and otherwise the next time it opens. `tools/skills-source.js` remembers a fingerprint of the text already read, so each change costs one request, and Find again asks again. The model is not shown the saved skills, and finding only ever adds. The first + on a job card asks in a pop-up dialog. The notes behind i and on Find again show on hover or focus. In the popup, Tracker, Resume and Settings sit behind a ☰ menu.

## Your details

`POST /details` drafts details and standard answers from the profile with the agent loop. Refine with AI treats what is in the answer boxes as the person's points, and each rewritten box offers the way back. It runs when the settings page sees a new resume or LinkedIn text and nothing is approved yet. The draft is kept encrypted as `detailsDraft`, which nothing fills from. The person checks it before it is saved as `details` (`tools/details.js`). It also lists education, one entry per college with degree, field, dates and GPA, and work experience, one per job, most recent first. `SECTIONS` in `details.js` names those parts, and the server offers them to the model with `save_education` and `save_experience`, refusing a value the profile does not state (for dates and descriptions, only a year or number it does not state).

## Notice on a finished job's page

While access to all websites is allowed, `background/status-notice.js` looks at each tab's address and title, and if they point at a job the person applied to, skipped or found closed, shows that on the page in the same box the Fill button uses (ADR 0026). It reads the page's text only then, and only to find the company name. It does not replace a box already in use, or the "Marked as Applied" notice with its Undo. Closing it keeps it away while the tab shows that job, and it goes when the site moves on to another job.

For a check, the page reader leaves out sidebars, navigation and blocks of other openings, such as "Similar jobs" (`ports/extract-page.js`), so their skills are not counted against this job. It first presses "See more" and the like, and says when part of the job stayed closed (ADR 0027).

## Resume suggestions

The resume page (`resume-page/`) takes one rated job from the tracker and lists its missing skills. A skill the person added with + but that the resume and LinkedIn text do not show is still listed and counted, here and in the popup, though it counts as theirs in the score. If the user says what they did with one, the worker (`suggest-line.js`) checks the skill is missing for that job and sends the skill and that description to the server, and nothing else from the profile. `suggest.py` makes one model call and checks the draft in code: it must name the skill and add no number the user did not give. The employer is used only if the user typed it. The line is shown with "If true:". Drafts are kept only while the page is open. What the user wrote is saved (`tools/skill-notes.js`, encrypted), filled in again when a later job misses the same skill, and can be deleted there or in settings. The score is unchanged until the resume is.

## Form filling

Country and state boxes are filled in the extension from the saved city (`tools/home.js`), country first. A dropdown the site preselected is changed only if it does not fit, and never one the person picked after Parakh first read the form.

A city, town or location box left open in the Fill box suggests cities from the same built-in list as settings. The panel cannot read the list, so it asks the service worker (`step: "cities"`); what is typed stays in the extension. Picking one puts in the city name.

Where a form has its own box for the phone's country code, the code is left off the number Parakh types, with or without a space or dash after it. A leading dash is dropped from any phone number.

The popup always offers Fill this form and Review this job side by side, because its guess about the page can be wrong. On an application form Fill is highlighted and it shows how many fields are filled and what only the person can do. A form that adds or drops a box gets new numbers when it is read again, so Save and Draft then match on the label, if only one box has it. A career page may hold the form in a frame from a hiring system. If the page itself has no application form, the worker reads the frames it has access to, takes one only if it asks for a resume, or for name, email and phone, and fills that. The popup asks the worker whether the open page has an application form: one that takes a resume or asks two of name, email and phone, or a later page of the same website in a tab that was filled, which may be only a box or two to tick. A later page in a tab that was filled gets the button only if it is such a form, or a form on the same website. Fill runs `background/fill-form.js`: `ports/form-fields.js` reads the visible questions (never what is typed), naming each by its label, even one the page only puts beside the box, or by the words written above a set of choices; choices a site names alike or not at all take the words beside them, and one with no words is never picked (Yes and No drawn as two buttons are listed for the person and never pressed), the server's `POST /forms` plans the answers, and the same file types them in. Each text box is entered and left as a person would, since some sites count a value only once the box is left; one that suggests as it is typed in stays focused while the suggestion is picked. A radio button is chosen by clicking it, since sites built with React ignore one set any other way. A dropdown the site draws itself is opened (a press and a release, since sites differ) and its matching option clicked, one drawn as a button over a hidden select (jQuery's) is read through that button, a box that only its arrow opens (jQuery's too) has the arrow pressed, a box that suggests as it is typed in keeps only a suggestion that reads the same, and a tick-all question, or a lone box such as consent, is ticked only as the person picked in the panel. A tick box the form marks as required is its own statement, even when it shares a name with another, and its text is shown whole (up to 1000 characters). Nothing else is clicked (ADR 0024). The resume file uploaded in settings is kept encrypted (`tools/resume-file.js`, up to 3 MB) and put in the first empty file box that asks for a resume or CV and accepts its type. It goes in first, and the rest is typed once the form has stopped changing, since some sites read the file and redraw their boxes. The server never gets it (ADR 0022). `parakh/forms.py` fills matches in code, converts the notice period when it comes out whole, and runs the agent loop only for text questions the person pressed Draft with AI for (`tools/fill-cache.js` keeps those answers so none is asked twice), with the tools `get_form_questions`, `get_my_profile`, `get_saved_answers`, `calculate_experience` and `fill_application_form`. `ports/fill-panel.js` leaves a button on the page, in a shadow root closed to the page's own scripts, and draws its box coming out of the Parakh icon, with a tail pointing at it. Pressing the icon folds the box away and back. The header has Minimize, which does the same, Open in a new tab, which asks the worker since a web page may not open the extension's pages, and close. Box and icon are dragged, or moved with the arrow keys, together (the place is kept in local storage as `floatingSpot`, shared with the floating icon), and the box opens toward where there is room. A redraw that arrives while the pointer is held waits for the release, so a drag is not lost. Where the floating icon is on the page, the small button leaves it alone. An open box draws its own icon over the floating one, so opening Parakh or closing that icon for a page means removing the box first. When a form shows its next step without loading a page, and none of the questions it was filled from is still on show, the box drops its list and offers Fill this page and Review this job. Review opens Parakh's panel on the page, or the popup where access to all websites was not given, and runs the free check there. The box shows its messages under the Parakh header, lists what was typed, and offers what is left to answer there. If the server cannot plan, every empty question is still offered there, with the reason. A dropdown's Please Select line counts as empty, and the server gets at most 2000 choices for one question. Boxes under a college or company name are handled apart (`tools/blocks.js`, ADR 0025): filled from the lists in Your details, grouped under that name in the panel, never sent to the server, and what is saved there is remembered with that college or job. A date split into a Month box and a Year box takes its name from the words over the pair, and each box gets its part of the saved date. A job still held has no end date, so where the block has a tick box that says so, its To boxes are not listed as open. Words a site hides from screen only, such as Workday's "current value is MM/YYYY", are not taken for that name. Fields are listed in the order they stand on the page, so a dropdown drawn as a button stays with its college, and the same tick box in each job block is a box of its own, not one tick-all question. Where Your details hold more jobs or colleges than the form shows, `ports/add-entry.js` presses that section's Add button for each one missing, one at a time: what is shown is filled first, and each new set of boxes is filled before the next is asked for (ADR 0029). Where Parakh named a block itself, the panel can give it another saved one. Each filled answer has Change, which puts its question back among the open ones; the page keeps the value until Save, which may type over it only while it still reads the same. Ticks, attached files and the names that say whose college or job a block is are not offered. Save and Fill this form both type what was entered in the panel and then read the page again, so nothing picked there is lost and what was just saved can fill more. Save keeps those answers in `tools/answer-bank.js`, encrypted, for later forms, except where two boxes on the form share a name; Draft with AI only writes into the panel (ADR 0015). What the person had typed in that box goes with the request as their points, and the answer is checked against them as well as the profile. The panel notes that the answer is AI generated and offers the way back to what was there.

On Your details, Refine with AI covers the page with a dialog until the server answers, so nothing is pressed half way (`settings/refine-view.js`). The cover is an animation, not real progress. It then says it is done and points at Approve and save, or says why it failed.

A page's pop-up window, such as LinkedIn's Easy Apply, is a modal dialog: it draws over everything and the rest of the page ignores clicks. `content/over-popups.js` moves the icon, panel and Fill box inside it while it is open, and back afterwards. While it holds a form, only its questions are read. One headed "Apply to ..." counts as an application at every step, though a step may ask only its own questions. A form in a frame from another website or in a closed part of the page is not reached this way.

A short create-account page (an email box, plus a second password box or one marked new) gets the saved email only, typed by the extension with nothing sent to the server. Its consent box is put in the panel for the person to tick, and a box that is there to catch programs is never read. Sign-in pages are not offered, and password boxes are never read or filled. A create-account page with only one unmarked password box is missed.

## Job page icon

On install, `toolbar-icon.js` hands Chrome the addresses in `job-sites.js`. Chrome shows the dark green icon there and the light green one elsewhere (ADR 0011), and settings says what the two mean.

## Look

`ui/theme.css` holds the colours and shared parts, `ui/brand.js` the top bar, and `icons/` the logo (`logo.svg`) with the PNG toolbar icons made from it.

## The tracker

One skill or question is kept once. `tools/skill-merge.js` folds names that `ALIAS_GROUPS` (`tools/quick-check.js`, the same groups as the server's `tools/skills.py`) takes as one skill, and keeps the other names beside it (`skillMerges`, encrypted). `tools/answer-bank.js` joins two saved questions only when filling the form would also take them as one: the same words, or a group in `tools/same-question.js`, the same list as the server's `SAME_QUESTION`. What the person keeps separate is never joined again. When a posting names a skill another way, or two ways, the result carries those names (`askedAs`) and the popup says so behind an i. No model call is used for any of this.

`src/tools/applications.js` is the one place that knows the shape of the saved list. The popup's Apply, Save and Skip buttons and the tracker page all go through it. The buttons ask the worker (`save-job.js`), which takes the score and requirement results from its own record of the review, so no page can supply them. Job title and company come from the server's `match_skills`, which keeps them only when the words are in the job text. Statuses are never picked from a list, and as little as possible is up to the person (chosen by the owner). Every review that ends with a score lists the job as skipped (`run-controller.js` calls `onFinished`), and the Apply, Save and Skip buttons move it. Apply opens the posting and marks it applying, and the popup says nothing was sent. Pressing Skip also stamps the job as skipped by the person, which every other rated job is not: the popup then shows only that it was skipped, with the score, and Unskip takes the stamp off. The status itself is a label, not a field to edit. A job Parakh saw closed also keeps the address it was seen at, and a career page whose address names the company and the job title counts too, because a closed page often names neither. Applied is set by the applied check (`background/applied-check.js`): in a tab where Apply was pressed or a form was filled, a new page that says the application was received, with no form left on it, marks the job and shows Undo. Only a yes or no comes back from the page. It sees only the same website, so otherwise the popup shows how many jobs are left to ask about, pressing that count opens the list, and the tracker shows the same on each one, asking whether you finished, and Not yet is not asked again until the browser restarts or Apply is pressed again (chosen by the owner). A review never overwrites a status the user chose, and a full list drops the oldest skipped job first. `src/tracker/` lists jobs highest score first, with totals and a filter by status, with the buttons for the other statuses and remove. It reads the encrypted storage directly.

## Network

`src/ports/agent-server.js` is the only code in the extension that calls the network, and only to `127.0.0.1` (a static test enforces it). `src/ports/page-reader.js` reads the active tab with `chrome.scripting.executeScript` and `src/ports/extract-page.js`, which prefers `main`, `article` or `[role=main]` and falls back to the body. It only works after the user opened Parakh on that tab (`activeTab`). Paste mode uses the pasted text in its place.

## Profile inputs

The saved profile holds resume text, LinkedIn text, skills and preferences. The settings page fills the resume from an uploaded PDF, Word or text file (`src/resume/`, all on this machine) or from pasted text. The LinkedIn text can come from the PDF the person saves from their profile, read like a resume file. Otherwise it comes from the open profile tab: the user clicks the Parakh icon there and presses a button, and the worker reads the page like any other page (`src/background/capture-linkedin.js`). The page is first scrolled to the end and back, because LinkedIn draws some sections only as they come into view (`src/ports/load-page.js`). Only the profile's own sections are kept, found by their headings, so posts, other people's headlines and LinkedIn's footer links do not count as experience (`src/tools/linkedin-text.js`). Matching searches resume and LinkedIn text together.

Preferred locations are picked from a built-in list (`tools/cities.js`), which shows state and country and takes other spellings. The City box in Your details offers the same list (`settings/city-box.js`). Only the city name is saved, a place that is not listed is kept as typed, and `server/parakh/tools/places.py` knows the same spellings, which a test checks.

## The vault

A passphrase is required (ADR 0008). `src/vault/crypto.js` is the only file with cryptography and uses Web Crypto only. A random 256 bit data key encrypts each saved item with AES-GCM, a fresh random IV every time, and the item name as additional authenticated data. The passphrase derives (PBKDF2, SHA-256, 600,000 rounds, random salt) a key that wraps the data key, so changing the passphrase re-wraps one small record.

While unlocked, the data key sits in `chrome.storage.session` (memory only, gone when the browser closes, not readable by web pages). The vault locks itself after 30 minutes without use, checked when it is next used, so no alarm permission is needed. `src/ports/vault-storage.js` encrypts the protected keys (`profile`, `applications` and the old `apiKey` entry) on write and decrypts on read, and throws a "locked" error that the popup and settings turn into the unlock screen. Values saved before the vault existed are encrypted when the passphrase is created. The optional passphrase hint is stored in plain text so it can show on the unlock screen, and the settings screen says so. It cannot contain the passphrase. Reset erases the protected data and the hint, because a forgotten passphrase cannot be recovered.

The unlock, create, change and reset actions run on the extension's own pages (settings and popup), not through worker messages, so the passphrase never travels in a message.

## Parakh Prep MCP server

`server/parakh_mcp` is an MCP server (ADR 0031), separate from the review server. `server.py` defines the seven tools and the middleware that turns every failure into one envelope, `store.py` keeps packs as files, `search.py` calls Tavily, `packs.py` holds the rule that a question is reported only when a search returned its source, and `dashboard.py` draws the Prefab page. `web.py` serves it on `127.0.0.1` only, with the editor and reader tokens.

On Parakh's side, `parakh/mcp_client.py` connects to the server and wraps each of its tools as an ordinary `Tool`, so the registry checks the arguments and the trace shows the calls as it does for Parakh's own tools. A page tool gives the model only its short text. A question the server asks, such as whether to delete, goes to the person at the terminal, never to the model. `parakh/prep.py` is the terminal run, with the prompt in `prep_prompt.py` and a scripted model in `prep_fake.py`.
