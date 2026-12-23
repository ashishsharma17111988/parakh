# 0002: activeTab and an optional host permission

Status: accepted

## Context

The extension must read the job page and call the OpenAI API. Broad host permissions would warn users at install, invite more store review, and give the extension access to every site.

## Decision

- Read pages with `activeTab` and `scripting`. Access exists only for the tab the user clicked on, and only after the click.
- Declare `https://api.openai.com/*` as an optional host permission. Ask for it when the user turns the agent on.
- No background content scripts.

## Consequences

- Install shows no scary warning.
- The user can see and revoke the one network permission.
- The page reader cannot run on a schedule or watch pages. That is fine for this use case.
- A static test fails if the permission list changes without an ADR.
