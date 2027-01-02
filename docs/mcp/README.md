# Parakh Prep MCP server

Parakh Prep by UVAS Solutions gets you ready for an interview. You give Parakh a job, and its agent finds what candidates say that company asks, saves a prep pack on your computer and shows it as a dashboard. ADR 0031 has the design.

## The tools

| Tool | Kind | Does |
| --- | --- | --- |
| `search_interview_reports` | internet | Searches the web (Tavily) for interview reports for a company and role |
| `prep_create` | local files | Saves a new pack. Editor only |
| `prep_list`, `prep_read` | local files | Lists and reads packs |
| `prep_update` | local files | Changes a pack at the version you read. Editor only |
| `prep_delete` | local files | Deletes a pack after the person says yes. Editor only |
| `show_prep_dashboard` | Prefab page | Draws the pack: counts, questions, focus areas, sources |

## Run it on Windows

In PowerShell, from `server/`, after the steps in `server/README.md`:

```
pip install -r requirements.txt
python -m parakh_mcp --new-tokens
```

Paste the two lines it prints into `.env`, and add `TAVILY_API_KEY`. Then start the server and leave the window open:

```
python -m parakh_mcp
```

In a second window, from `server/` with the same virtual environment:

```
python -m parakh.prep --fake        scripted model, no OpenAI key needed
python -m parakh.prep               your model from .env (OpenAI by default)
python -m parakh.prep --reader      the read-only token: watch the change get refused
```

Each run writes a log to `server/logs/`. Open the dashboard link at the end of the run in your browser. Without a Tavily key, start the server with `--offline-search` to use made-up sample reports.

## The one prompt

`server/parakh/prep_prompt.py` holds it: "I have round 1 at Zomato for a Senior Data Engineer role on Friday. Using my resume and this JD, build my prep guide from what candidates report online, save it, and show it to me on a dashboard." `--ask` takes your own instead. The agent reads the job and the resume (Parakh's own tools), searches (internet), saves a pack (local files) and draws the dashboard (Prefab).

## What is in this folder

- `sample-run.jsonl` and `sample-run-terminal.txt`: a full run with the scripted model over HTTP.
- `sample-run-reader.jsonl` and `sample-run-reader-terminal.txt`: the same run with the read-only token. `prep_create` is refused with `forbidden_role` and the model says so.
- `test-output.txt`: the MCP tests and the server suite's coverage.

## Safety, in short

- A reader token cannot create, change or delete. A delete always asks the person, and a no keeps the pack.
- Every error says what to do next. A question counts as reported only when its source came from a real search.
- The server answers only on this computer and refuses web pages. The dashboard cannot load anything from elsewhere.
