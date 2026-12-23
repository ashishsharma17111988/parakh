# Parakh

A Chrome extension that checks how well a job posting matches your resume. Open a job page, click the extension, and an agent reads the page, reads your saved profile, compares skills, works out your years of experience and gives a rating with the reasons.

Status: in development, iteration 6 of 8. The review and the job tracker work. Resume suggestions and form filling come next. See `docs/plan.md`.

## How it works

The extension runs a loop. It asks the OpenAI model what to do, runs the tool the model picks, adds the result to the conversation and asks again. The popup shows the rating. Every step behind it is on the review trace page, linked at the bottom of settings. The match score is computed by code, not by the model.

Details are in `docs/architecture.md`. A Python version of the agent is in `server/`; the extension is not connected to it yet.

## What it will not do

- It does not submit applications for you. It can fill a form after you approve, and you press Submit. Sites such as LinkedIn restrict automation, so this keeps you in control and lowers, but does not remove, the risk to your accounts.
- It does not predict whether you will be hired. The score is how many of the listed skills you cover.
- It does not send anything anywhere except the OpenAI API, and only when you click.

## Privacy

Your resume, LinkedIn text, skills, saved reviews and OpenAI key stay on this computer, encrypted with a passphrase you choose (AES-GCM, with a key derived by PBKDF2 using 600,000 rounds). Parakh cannot recover a forgotten passphrase, only reset your data. The encryption protects data stored on disk and in a copied browser profile. It does not protect against software that already controls your browser while Parakh is unlocked, and Parakh locks itself after 30 minutes without use. Parakh has no server and never sees the key or the passphrase. When you run a review, the page text and the parts of your profile the agent asks for are sent to OpenAI.

## Try it

1. Open `chrome://extensions`, turn on Developer mode, choose Load unpacked and pick the `src` folder. It needs Chrome 116 or later.
2. Open Parakh settings. Create a passphrase, save your OpenAI key, press Allow Parakh to contact OpenAI, and save your resume.
3. Open a job page, click the Parakh icon and press Review this job. Every rated job appears in the tracker as Skipped. Press Apply, Save or Skip in the popup or the tracker. Apply opens the posting and shows the job as Applying. You still fill in and send the application yourself, and marking it Applied will come with the apply feature. If the page cannot be read, Parakh asks you to paste the job text.

## Development

Commands:

```
npm test
npm run lint
npm run test:e2e
npm run build
```

Read `AGENTS.md` before contributing.
