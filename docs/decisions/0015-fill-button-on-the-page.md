# 0015: A fill button that stays on the application website

Status: accepted

## Context

Application forms often run over several pages. Opening the popup on each one is tedious, so the owner asked for a button that stays on the page. Showing it on every website would need access to all pages, which the owner had turned down.

## Decision

- The first fill starts in the popup. It leaves a button on the page, and tabs that have it are remembered in session storage.
- When a new page loads in such a tab, the worker adds the button again. `activeTab` allows this while the tab stays on the same website. On another website Chrome refuses, and the person clicks the Parakh icon once. No permission is added.
- The button lives in a shadow root, closed so that the page's scripts cannot read the answers shown in it, and acts only on a real click (`event.isTrusted`), so a page cannot press it for the person.
- The panel lists every value it typed and marks what AI wrote.
- What the person wrote in a question's box frames the AI answer, together with the resume and LinkedIn profile. The panel says it was AI generated, only to the person, and one press takes the box back to what it held before. Numbers the person wrote may appear in the answer.
- Long answers are about three sentences, start straight with the experience, lean on the most recent role and reuse the question's words. The same wording rules apply to the standard answers in Your details.
- Code fills what matches, including common rewordings. A choice is made only when an option reads the same as the answer. The model costs money, so it is called only when the person presses Draft with AI, and only for text boxes. Choices, numbers and dates are left to the person.
- What the person types on the panel is saved when they press Save, encrypted, and used on later forms. Long answers about an employer are reused only on that page. Passwords, bank and identity numbers are never saved.
- The model never reads saved salary, visa or notice period answers. Salary, visa, notice period and the like never reach it.
- What the model said is kept in session storage, so the same question is not asked twice.
- Only visible fields are read, and never what they hold.

## Consequences

- Forms inside a frame from another website are not read yet.
- Custom dropdowns that are not real form fields are not filled yet.

Added 2027-01-01: a page left open while Parakh was updated can no longer reach it. The box then says to reload the page, and keeps what was typed so it can be copied.
