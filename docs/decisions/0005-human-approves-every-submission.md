# 0005: A person approves every submission

Status: accepted

## Context

Auto apply tools exist for LinkedIn, Naukri, Indeed and others. LinkedIn bans bots and warns that members who use such tools risk having their accounts restricted or shut down. Other sites have similar terms. Mass automatic applying also produces low quality applications. Account loss would fall on the user, not on us.

## Decision

- The agent may fill an application form. It never submits one.
- `fill_application_form` does not click submit, next, send or apply controls. A static test and an end to end test check this. The one thing it clicks is a choice it is making: a radio button, or a Yes or No button that cannot send a form (ADR 0024).
- Nothing is filled until the person presses Fill, and that press is the approval. The person checks the fields on the page afterwards, and is told which ones AI wrote and which are left (changed 2026-12-25, see ADR 0015; before, the popup showed a preview first).
- Real job sites are added one at a time after reading their terms. LinkedIn is last, if at all.

## Consequences

- The product story is "prepares everything, you stay in control".
- Risk to the user's accounts is lower but not zero, so the README says so.
- No scheduled or background applying. This matches ADR 0002, which has no background page access.
