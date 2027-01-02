# Parakh server

The agent behind the Parakh extension, in Python. The extension sends a job page and a profile, this server runs the loop (model call, tool, model call) and the extension asks for the result. It has its own dependencies and tests and imports nothing from the extension, so this folder can become its own repository.

## Run it

Needs Python 3.11 or later. In Windows PowerShell, from this folder:

```
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Put your OpenAI key in `.env`, then:

```
uvicorn parakh.main:app
```

It listens on `http://127.0.0.1:8000`, where the extension looks for it. Keep the window open while you use Parakh.

To work on the code, run `pip install -r requirements-dev.txt`. Then `pytest --cov` runs the tests with coverage, `ruff check .` and `ruff format .` look after mistakes and style, and `mypy` checks types. CI runs all of them.

## Debug it

No server needed. This runs one review in the terminal and prints every model call, reply, tool call and result:

```
python -m parakh.debug --fake --pdb
```

`--fake` replays scripted replies about a sample job: free, no key. Leave it out to call OpenAI. `--pdb` stops before every model call. At the `(Pdb)` prompt, `p messages` shows what is about to be sent, `n` steps, `s` goes into the call and `c` continues. `--job`, `--resume` and `--skills` use your own text.

To stop somewhere else, write `breakpoint()` on any line, for example in `parakh/agent.py`. In the running server, set `PARAKH_LOG_LLM=1` in `.env` to print what each request and reply holds: the job, tool names and sizes. With `--resume` this command prints the same short form, while `p messages` at the `(Pdb)` prompt still shows everything. The key is never printed.

## The API

| Request | Does |
| --- | --- |
| `POST /reviews` with `{"page": {"title", "url", "text", "spotted"}, "profile": {"resumeText", "linkedinText", "skills", "preferences"}, "maxCalls"}` | Queues a review that makes at most `maxCalls` model calls (4 to 20, 10 if left out). Answers `202 {"id"}`, or `429` when too many wait |
| `POST /details` with `{"profile", "answers"}` | Drafts details and standard answers with the agent loop, improving the current `answers` if given. Answers `{"details", "answers"}`, or `502 {"detail"}` |
| `POST /skills` with `{"profile"}` | Picks out the skills the resume and LinkedIn text name, with the agent loop. Answers `{"skills"}`, or `502 {"detail"}` |
| `POST /connection` with `{"model"}` | Checks that the model answers and calls a tool. Answers `{"ok": true}` or `502 {"detail"}` |
| `GET /ollama/models` | Lists the models in Ollama on this computer that support tools. Answers `{"models"}`, or `502 {"detail"}` when Ollama is not running |
| `POST /forms` | `{"fields", "profile", "details", "answers", "useAi"}` gives `{"plan", "left", "askable", "asked", "note"}`: what to type in an application form. The model is called only with `useAi`, only for text questions code cannot match, and never about salary, visa or notice period |
| `GET /reviews/{id}` | `{"id", "status", "events", "match", "error"}`. Status is queued, running, done, error, step_limit or cancelled |
| `DELETE /reviews/{id}` | Cancels it |
| `POST /suggestions` with `{"skill", "done"}` | Drafts one resume line for something the user says they did. Answers `{"line", "employer", "place"}`, or `502 {"detail"}` when there is no usable draft. One model call, not queued |

`POST /reviews`, `/suggestions`, `/details`, `/skills` and `/connection` also take an optional `model`: `{"provider", "model", "apiKey", "baseUrl"}`, the choice made in the extension's settings. Without it, `.env` decides.

`events` lists what happened so far: `model`, `tool_call`, `tool_result`, `final`, `error`, `step_limit`. `model` and `tool_result` carry `ms`, how long the call took. `preferences` holds `locations`, `workModes` and `noticePeriodDays`. With the server running, `/docs` shows the request shapes. `../contract/review-example.json` is one full answer.

## How it is put together

`main.py` picks the real parts and passes them in: the model client, the job store and the queue (`ports.py` says what each must do). Tests pass fakes. `agent.py` is the loop, `tools/` holds the review tools (`details.py`, `find_skills.py` and `forms.py` add their own) and `llm.py` speaks the OpenAI chat API, with `claude.py` translating for Claude.

## The Parakh Prep MCP server

`parakh_mcp/` is an MCP server for interview prep, and `python -m parakh.prep` joins its tools to Parakh's agent loop. `../docs/mcp/README.md` says how to run both, and ADR 0031 why they are built this way. It needs `TAVILY_API_KEY` and the two `PARAKH_MCP_` tokens in `.env`.

## Privacy and limits

A review sends your resume and the job text to this server, which sends what the model asks for to the model service you chose in `.env`. Jobs stay in memory and are dropped ten minutes after they finish. The server refuses requests from web pages and from other host names. Any program on your computer, or another extension you installed with access to this address, can still call it. It has no sign-in, so do not put it on the internet as it is.

## Using Claude instead of OpenAI

In `.env` set `PARAKH_PROVIDER=claude` and `ANTHROPIC_API_KEY`, then restart the server. Run `pip install -r requirements.txt` first if you installed before this was added. The default model is `claude-opus-5-6`. `PARAKH_CLAUDE_MODEL=claude-haiku-5-5` costs much less.

Prompt caching is on, so the parts each call repeats are billed at a lower price when Claude reads them back within five minutes. Writing them to the cache costs a little more than normal input. The server log shows how many tokens came from the cache.

## Using Ollama or another service

Parakh works with any service that offers the OpenAI chat API with tool calling. The model must support tools, or it cannot read the job or produce a score.

For a model on your own computer, [install Ollama](https://ollama.com), pull a model, and set in `.env`:

```
PARAKH_PROVIDER=ollama
PARAKH_MODEL=llama3.2
```

Then `ollama pull llama3.2` and restart the server. Meta's Llama models run this way. Nothing leaves your computer.

Give Ollama a larger context. On smaller graphics cards it starts at 4,000 tokens, which is too little for a resume and a job page, and it drops the rest without saying. Raise the context length in the Ollama app's settings to 32,000 or more, or set `OLLAMA_CONTEXT_LENGTH` before starting it. Small models may also call tools badly. Drafting a resume line stops after 25 seconds, so a slow model can miss that.

Grok, Gemini and OpenRouter need only a key, and OpenRouter also a model name such as `company/model`:

```
PARAKH_PROVIDER=grok
PARAKH_API_KEY=your-key
```

With `PARAKH_MODEL` empty, `grok` uses `grok-4.7` and `gemini` uses `gemini-3.8-flash`. Both are asked for low reasoning effort, because their thinking is billed and the score is worked out by code. OpenRouter passes your text on to the company that runs the model you pick.

For any other hosted service, use its address and key:

```
PARAKH_PROVIDER=compatible
PARAKH_BASE_URL=https://the-service.example/v1
PARAKH_MODEL=the-model-name
PARAKH_API_KEY=your-key
```

Your resume and the job text then go to that service. The OpenAI and Anthropic keys are never sent to it.

To check a setup without the extension, run `python -m parakh.debug` in this folder. It reviews a made up job with a made up resume and prints every model call. If the model never calls a tool, the review ends with an error that says so.
