# 0015: A fill button that stays on the application website

Status: accepted

## Context

Application forms often run over several pages. Opening the popup on each one is tedious, so the owner asked for a button that stays on the page. Showing it on every website would need access to all pages, which the owner had turned down.

## Decision

- The first fill starts in the popup. It leaves a button on the page, and tabs that have it are remembered in session storage.
- When a new page loads in such a tab, the worker adds the button again. `activeTab` allows this while the tab stays on the same website. On another website Chrome refuses, and the person clicks the Parakh icon once. No permission is added.
- The button lives in a shadow root and acts only on a real click (`event.isTrusted`), so a page cannot press it for the person.
- Code fills what matches exactly. Only the questions left over go to the model, and every value it offers is checked. Salary, visa, notice period and the like never reach it.
- Only visible fields are read, and never what they hold.

## Consequences

- Forms inside a frame from another website are not read yet.
- Custom dropdowns that are not real form fields are not filled yet.
