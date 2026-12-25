# CLAUDE.md

@AGENTS.md

## Working with the owner

- Plan first. For each iteration, restate the goal from `docs/plan.md`, list the files you will touch, then build.
- Work on a branch named `iter-N-short-name`. Open a PR. Do not merge.
- Show a mockup before any UI change and wait for a go-ahead.
- Write the tests along with the change. Before saying something is done, run `npm run coverage` and `npm run lint`, and for server changes `pytest --cov`, `ruff check .`, `ruff format .` and `mypy` in `server/`. Say which commands you ran and what coverage they showed.
- Update `docs/plan.md` status and any affected doc in the same PR.
- The owner is on Windows. Paths in docs and scripts must work there.
- The code lives at `C:\src\code\parakh` on the owner's machine.

## When unsure

Ask one short question rather than guessing, especially about permissions, anything that sends data off the machine, and anything that changes what the person sees.
