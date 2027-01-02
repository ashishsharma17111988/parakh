# 0031: Parakh Prep, an MCP server for interview prep

Date: 2027-01-02. Status: proposed.

## Context

The agentic AI course asks for an MCP server with at least three tools (one that reaches the internet, one that creates, reads, changes and deletes local files, and one that draws a page with Prefab), joined to the Session 3 agent, which is Parakh. One prompt has to use all three. A tool that changes data must be refused for a read-only caller or need approval, every error must tell the model what to do next, and at least three contract tests must run without a model.

Parakh already reviews a job against a resume. The next thing a person needs after a good match is to get ready for the interview. So the server is Parakh Prep by UVAS Solutions: it finds what candidates say a company asks, saves a prep pack, and shows it as a dashboard.

MCP servers and the FastMCP and Prefab libraries are Python. The browser engine (ADR 0028) has no way to run one, so the server and its client live in `server/` only. The browser engine does not change.

## Decision

- A new package, `server/parakh_mcp`, is the MCP server. It imports nothing from `parakh`, so it could become its own repository. It runs with `python -m parakh_mcp` on `127.0.0.1:8765/mcp` over streamable HTTP.
- Seven tools:
  - `search_interview_reports` searches the web with Tavily. Snippets come back under the key `untrustedSnippet`, and the server's instructions tell the model to treat them as data.
  - `prep_create`, `prep_list`, `prep_read`, `prep_update` and `prep_delete` keep prep packs as JSON files in one folder.
  - `show_prep_dashboard` is an MCP app tool: it returns a Prefab page for clients that draw pages, and a short text with a link for the model.
- A question is marked as reported by candidates only when its source address came back from a search this server ran. Any other address is dropped and the model is told which question lost it, so a model cannot make up a report.
- Two tokens in `server/.env`: the editor may change packs, the reader may only read. A change from the reader is refused with `forbidden_role`. The tokens must differ and be at least 24 characters, or the server does not start.
- A delete asks the person through the client (an MCP input request). The second round deletes only when the server's sealed note from the first round comes back with a yes, so a client cannot skip the question.
- Every failure is one JSON envelope: `{ok: false, code, message, next_step, retryable}`. Bad arguments, unknown tools, timeouts and crashes are turned into it too, and a crash never shows its text.
- Parakh's agent loop gets the server's tools through `parakh/mcp_client.py`, which makes each one an ordinary `Tool`. `python -m parakh.prep` runs Parakh's job tools and the server's tools together on one request. `Registry.run` is now async, so a tool may be async.

## Consequences

Safety limits, each covered by a test:
- Pack ids must be 32 lowercase hex characters, checked by the schema and again by the store, so no path leaves the folder. Files are written to a temporary file and renamed, so a failed write leaves nothing half done. A change must name the version it read.
- Limits on every field, 40 questions, 200 packs and 512 KB a file. Requests over 256 KB are refused.
- The server answers only to `127.0.0.1` and `localhost` on its own port, and refuses any request from a web page (an `Origin` header).
- The dashboard page has a strict content policy: no scripts or connections from anywhere else, and it cannot be framed. Text from the model and the web reaches the page only as data, never as part of its layout.
- Logs hold no tokens, resume text or tracebacks (ADR 0018).

Limits to know:
- The list of searched addresses lives in memory. After a restart, a new citation needs a new search, while sources a pack already had still count.
- The delete question is asked by the client. A client that answers yes by itself could delete without a person. The token is the real boundary.
- The dashboard link has no token. It works only on this computer, and the id is 128 random bits.
- There is no tool that fetches a page, because it would let the model reach any address on this computer's network.
- `--offline-search` answers every search with made-up sample reports, for a demo without a Tavily key.
