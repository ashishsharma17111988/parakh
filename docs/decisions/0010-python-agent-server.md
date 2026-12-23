# 0010. The agent moves to a Python server

Status: accepted by the owner, 2026-12-23. The extension is not connected yet.

## Context

The assignment needs Python. The owner also wants to step through the agent with pdb and read the model's replies.

## Decision

A FastAPI server in `server/` runs the loop, the tools and the OpenAI call. Reviews are queued and the caller polls, because several model calls take a while. The two halves share only the HTTP API, so `server/` can move to its own repository. The server's parts are passed in from `main.py`.

The OpenAI key moves to the server's `.env`. The profile stays encrypted in the browser and is sent with each review.

The server has a few runtime dependencies (`server/requirements.txt`). The extension still has none.

## Consequences

Using Parakh needs the server running. When the extension is connected, resume and job text will go to the server first, so the privacy wording changes in that same pull request. ADR 0003 (key in the browser) and ADR 0009 (request limits in the worker) will need updating then. Hosting needs sign-in, HTTPS, rate limits and a shared queue and store. None of that is built.
