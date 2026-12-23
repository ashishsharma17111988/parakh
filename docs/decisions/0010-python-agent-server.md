# 0010. The agent moves to a Python server

Status: accepted by the owner, 2026-12-23.

## Context

The assignment needs Python. The owner also wants to step through the agent with pdb and read the model's replies.

## Decision

A FastAPI server in `server/` runs the loop, the tools and the OpenAI call. Reviews are queued and the caller polls, because several model calls take a while. The two halves share only the HTTP API, so `server/` can move to its own repository. The server's parts are passed in from `main.py`.

The OpenAI key moves to the server's `.env`. The profile stays encrypted in the browser and is sent with each review.

The server has a few runtime dependencies (`server/requirements.txt`). The extension still has none.

## Consequences

Using Parakh needs the server running. Resume and job text go to the server first, and the privacy wording says so. The extension needs the `http://127.0.0.1/*` host permission and no longer the OpenAI one, which replaces that part of ADR 0002. The key no longer lives in the vault (ADR 0008 covers only the profile and tracker). The 25 second limit per call in ADR 0009 no longer applies, because the server makes the call and the worker only sends short requests. Hosting needs sign-in, HTTPS, rate limits and a shared queue and store. None of that is built.
