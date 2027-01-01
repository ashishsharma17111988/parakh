# 0014: A free check before the AI review

Status: accepted

## Context

Every review costs several model calls. The owner asked for a free first look, with the model used only when the person chooses it. The AI review is the core of the product, so it stays as it was.

## Decision

Review this job runs a check in the browser (`tools/quick-check.js`): which skills the posting names, which of them the profile shows, stated years, work mode and notice period. It gives a short verdict and no score. Review with AI then starts the agent loop.

Some skills are also ordinary words (react, swift, spark, excel). One counts only when it is written as a name: a capital inside a sentence, another skill beside it, or words such as "using" or "developer" (`tools/skill-words.js`). Years said of the company, as in "we have been around for 25 years", are not taken as years asked for (`tools/stated-years.js`).

## Consequences

The check only knows its list of skill names and the skills the person listed. It cannot tell a must have from a nice to have or read unusual wording, so it can miss things. A test keeps it in step with the server's skill names. Nothing it reads leaves the browser, and its result is not saved.
