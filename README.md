# Parakh

A Chrome extension that checks how well a job posting matches your resume. Open a job page, click the extension, and an agent reads the page, reads your saved profile, compares skills, works out your years of experience and gives a rating with the reasons.

[Watch Parakh in 3 minutes](https://youtu.be/3Q3izAwvdh0) on YouTube.

Status: version 1.0.0, getting ready for the Chrome Web Store. The review, the job tracker, resume suggestions, form filling and saved answers work. Form filling has been tried on a few real hiring systems, such as Workday and Greenhouse. Every form is different, so some fields may be left for you. See `docs/plan.md`.

## How it works

An agent runs a loop: it asks the model you chose (OpenAI, Claude, Grok, Gemini, OpenRouter, Ollama or another compatible service) what to do, runs the tool the model picks, adds the result to the conversation and asks again. It runs in your browser, or on a small Python server on your computer (see Two engines). The popup shows the rating. Every step behind it, with how long it took, is on the review trace page, linked at the bottom of About in settings. The match score is computed by code, not by the model.

On an application form, Parakh fills what it already knows without a model call, asks you for the rest, and remembers what you save. A model drafts a text answer only when you press Draft with AI, from your resume, your LinkedIn profile and anything you typed in that box, and you can take it back with one press.

Details are in `docs/architecture.md`.

## Two engines

The agent is written twice, with the same loop and tools. See [ADR 0028](docs/decisions/0028-two-engines.md).

- **In the browser**, in JavaScript. `npm run build` makes this version, which is the one for the Chrome Web Store. It needs no server.
- **On a Python server**, in `server/`. `npm run build:server` makes this version, and so does loading `src` as it is. Hosting for the server isn't set up yet, so it runs on your own computer.

## Parakh Prep (MCP)

Parakh Prep by UVAS Solutions is an MCP server in `server/parakh_mcp` that gets you ready for an interview: it searches what candidates report, saves a prep pack on your computer and shows it as a dashboard made with Prefab. It runs with the Python server only. See `docs/mcp/README.md` and [ADR 0031](docs/decisions/0031-parakh-prep-mcp-server.md).

## What it will not do

- It does not submit applications for you. It fills a form when you press Fill or Save, and you check it and press Submit. Sites such as LinkedIn restrict automation, so this keeps you in control and lowers, but does not remove, the risk to your accounts.
- It does not predict whether you will be hired. The score is how many of the listed skills you cover.
- It does not send anything anywhere except to the model service you chose (through the server on your computer, in that version), and only when you act: a click, or saving a changed resume or drafting your details after you save it. If you turn on Follow me, your browser lets Parakh read all websites; it puts a floating Parakh icon on pages that opens Parakh there, tells you on a job's page if you applied to it, skipped it or found it closed, and otherwise acts only on a tab opened from a job you reviewed.

## Privacy

Parakh's use of your data follows the Chrome Web Store User Data Policy, including the Limited Use requirements. The [privacy policy](docs/privacy-policy.md) covers the version without a server. This section says how data is kept in both, and where it goes in the version with the server.

Your resume, LinkedIn text, skills, details, saved answers, job ratings, saved jobs and the resume file you upload are stored in your browser, encrypted with a passphrase you choose (AES-GCM, with a key derived by PBKDF2 using 600,000 rounds). Parakh cannot recover a forgotten passphrase, only reset your data. The encryption protects data stored on disk and in a copied browser profile. It does not protect against software that already controls your browser while Parakh is unlocked, and Parakh locks itself after 30 minutes without use. With the server, when you run a review, the page text and your profile go to the Parakh server on your computer, which keeps them in memory only and sends what the model asks for to the model service. A key you enter in settings is stored encrypted in the browser. A key in the server's `.env` file is plain text there.

## Try it

1. With Node 22.13 or later, run `npm ci` and then `npm run build`.
2. Open `chrome://extensions`, turn on Developer mode, choose Load unpacked and pick the `dist` folder. It needs Chrome 123 or later.
3. Open Parakh settings. Create a passphrase, choose your AI service and enter its key under AI model, and save your resume.
4. Open a job page, click the Parakh icon and press Review this job. If you turned on Follow me, the icon opens Parakh as a panel on the page, which you can minimize, close or move to its own tab. A free check on your computer shows which of your skills the posting names. Press Review with AI for the full rating. If the page cannot be read, Parakh asks you to paste the job text. Every rated job appears in the tracker as Skipped. Press Apply, Save or Skip in the popup or the tracker. Apply opens the posting and shows the job as Applying. After Skip, Parakh shows only that you skipped the job, also when you come back to it, until you press Unskip.
5. On an application form, open Parakh and press Fill. Where the form has an Add button for more jobs or colleges, Parakh presses it for the others in your details. Check what it typed, answer what is left, and submit yourself.

To use the Python server instead, start it as `server/README.md` says and load the `src` folder in step 2. The two are separate extensions with their own storage, so keep only one switched on.

## Development

Commands:

```
npm test
npm run lint
npm run test:e2e
npm run build          the store version, in dist/ and as parakh-chrome-v<version>.zip
npm run build:server   the version that uses the Python server
npm run release -- minor   raise the version (or patch, major, or a number such as 1.2.0)
```

A build never changes the version. The Chrome Web Store takes each version once, so raise it in the pull request that prepares the next upload. GitHub also keeps the store zip of every build that passed: open the run under Actions and download `parakh-chrome-v<version>`.

Read `AGENTS.md` before contributing.
