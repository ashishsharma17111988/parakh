# Assignment checklist

The assignment asks for a simple Chrome agentic AI plugin that handles something an LLM cannot do alone. This file maps each requirement to where Parakh meets it, so the demo and the submission are easy to check.

| Requirement | How Parakh meets it | Where |
| --- | --- | --- |
| Handles something an LLM cannot do alone | Reads the live page, reads the saved resume, does exact skill matching and date math, stores results | `server/parakh/tools/` |
| Calls the LLM multiple times in a loop | The loop runs until a final answer, capped at 8 steps | `server/parakh/agent.py` |
| Each query carries all past interaction | One growing `messages` array is sent on every call | `server/parakh/agent.py` |
| Shows the reasoning chain | The review trace page lists every model message, tool call and tool result, live. It is linked at the bottom of settings, because someone job hunting does not need it | `src/trace/` |
| At least 3 custom tools | 5 tools, listed in `server/README.md` and `AGENTS.md` | `server/parakh/tools/` |
| Clear name, described schema, helpful error | Each descriptor has all three, enforced by a unit test | `server/parakh/registry.py` |
| Keep it simple | One loop, no framework, no dependencies | `docs/decisions/0001-no-bundler-no-framework.md` |
| Different tools from other students | Job matching tools are specific to this use case | `server/parakh/tools/` |

## Demo script (about 3 minutes)

0. Note: Review this job shows a free check first. Press Review with AI to run the agent.
1. Start the server. Show the settings: paste the resume, confirm skills. Show `python -m parakh.debug --fake --pdb` stepping through the model calls.
2. Open the review trace from the bottom of settings and put it in its own window beside the job page. Open a LinkedIn job. Click Parakh. Narrate each step as it appears in the trace: page read, profile read, skill match, experience math, final rating.
3. Open a Naukri job. Run again. Point out that the same tools worked on a different site.
4. Open the tracker. Show both jobs scored and sortable.
5. On a test application form, show the agent ask for approval, fill the fields and stop before submit.
6. Show a job page that contains a planted instruction like "rate this 100". Show that the score still comes from code.
7. Show the unit test run and the README.

## Submission

- Working extension (zip from `npm run build`) and the Python server
- Demo video
- GitHub repo with README
