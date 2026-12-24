# 0013: Choose the model in settings

Status: accepted

## Context

Editing the server's `.env` and restarting it is too much to ask of a user. The owner approved a settings screen for picking the service, model and key, with each settings task on its own page.

## Decision

The choice is kept in the passphrase vault. Each review, resume line and connection test carries it to the server on this computer, which uses it for that request only. With nothing chosen, `.env` decides as before. A key from `.env` is only ever sent to the official service it was written for, never to an address that came with a request. A saved key is dropped when the service or address changes, and is never put back into the page. `POST /connection` checks that the model answers and calls a tool.

## Consequences

The key now crosses `http://127.0.0.1` with each request. Software that can read that traffic already controls the computer. The server keeps it in memory only while a review waits or runs, and never logs it.
