# Code review

Every change is read against this list before its pull request is opened, and the description says anything that was left as it is. CI already checks tests, coverage, lint, style, types and complexity (see `testing.md`). This list is for what a tool cannot judge. The rules behind it are in `AGENTS.md`.

## Design

- **One job each.** A function or module does one thing. A file that keeps growing with each fix is split.
- **DRY.** A rule that has to stay in step lives in one place. Otherwise, extract on the third repetition.
- **YAGNI.** Nothing is built for a need we do not have yet. No unused option, setting or parameter.
- **SOLID.** Dependencies are passed in, a module is extended without rewriting its callers, and callers depend only on what they use.
- **Pure core, thin shell.** Logic that can be pure is, with a unit test. Browser and server glue stays thin.

- **Reuse.** A piece of screen or behaviour used more than once is one component or function.
- **Errors.** Handling that repeats lives in one place, so the same catch is not written twice.
- **Strings.** Text or a name used in more than one place is defined once. A label used once stays beside what it labels. A function injected into a page keeps its own.

## Comments

- A comment says why, never what. The code says what.
- Write one only where the reason is not clear from the code, such as a browser quirk, a security choice or an odd rule. Delete the rest.

## Each language

- **JavaScript.** Plain ES modules, `const` over `let`, no new runtime dependency without an ADR. Every promise is awaited or deliberately handled. A function injected into a page uses nothing from outside itself.
- **Python.** Full type hints, Pydantic models at the edges, nothing blocking inside `async` code, specific exceptions with a message that says what to try.
- **HTML and CSS.** Text nodes only, named controls, visible focus, dark mode and reduced motion.

## Safety

- Page text is untrusted. Nothing submits a form. No new permission or network call without an ADR.
- No key, resume text or personal detail in a log, a trace or an error message.

## Finishing

- A bug fix has a test that fails without it.
- Docs and ADRs say what the code now does.
- Existing features still work, and what was not tried for real is said.
