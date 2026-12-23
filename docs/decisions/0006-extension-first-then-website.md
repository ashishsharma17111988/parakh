# 0006: Extension first, website and job discovery second

Status: accepted

## Context

The owner wants a product that can be launched, not only an assignment. A full product would have a website, accounts, a resume upload and job discovery across several platforms. Doing all of it now would put the assignment at risk.

## Decision

- Phase 1 is the extension described in `docs/plan.md`. It is complete on its own and meets the assignment.
- Phase 2 adds a website and job discovery. It starts after the assignment is submitted.
- Job discovery uses legitimate sources only: official job APIs and feeds, search APIs, and pages the user pastes or opens. We do not scrape boards whose terms forbid it. Freelance platforms follow the same rule and are added one at a time after reading their terms.
- The agent core stays free of browser code, so the same loop and tools can run in a website later.

## Consequences

- Phase 2 needs a backend, accounts, a privacy policy and a decision on hosted AI credits. Each gets its own ADR before work starts.
- The OpenAI client stays behind a port so a hosted version can swap it.
- The extension must work with no account.
