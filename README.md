# Parakh

A Chrome extension that checks how well a job posting matches your resume. Open a job page, click the extension, and an agent reads the page, reads your saved profile, compares skills, works out your years of experience and gives a rating with the reasons.

Status: early development, iteration 1 of 8. See `docs/plan.md`.

## How it works

The extension runs a loop. It asks the OpenAI model what to do, runs the tool the model picks, adds the result to the conversation and asks again. Every step is shown in the popup, so you can see the reasoning chain. The match score is computed by code, not by the model.

Details are in `docs/architecture.md`.

## What it will not do

- It does not submit applications for you. It can fill a form after you approve, and you press Submit. Sites such as LinkedIn restrict automation, so this keeps you in control and lowers, but does not remove, the risk to your accounts.
- It does not predict whether you will be hired. The score is how many of the listed skills you cover.
- It does not send anything anywhere except the OpenAI API, and only when you click.

## Privacy

Your resume, skills and saved reviews stay in the extension's local storage. Chrome does not encrypt that storage, so anyone with access to your browser profile could read it. Your OpenAI key is stored the same way. Parakh has no server and never sees the key. The extension uses it only to send your requests to OpenAI when you click. When you run a review, the page text and the parts of your profile the agent asks for are sent to OpenAI.

## Development

Planned commands, available from iteration 1:

```
npm test
npm run lint
npm run test:e2e
npm run build
```

Read `AGENTS.md` before contributing.
