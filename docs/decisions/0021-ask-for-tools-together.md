# 0021: Prompts ask for tools together

Status: accepted

## Context

A review usually took six model calls: one for each of the five tools, then the answer. Every call sends the whole history again, so each extra one costs time and money. The prompts also left out rules the code enforces, so a skill or a draft could be refused for a reason the model was never told.

## Decision

- The prompts for reviews, details and form answers ask for every tool that is ready in the same reply. A review becomes: read the page and the profile, compare, answer. The loop already runs the calls of one reply in order, so `check_dealbreakers` can use the years `calculate_experience` found just before it.
- The prompts say what the code checks. A quote must name the skill, a draft must not use a number the profile does not have, and a resume line has a length.
- Personal qualities such as teamwork are left out of the skills of a job. They are already left out of the skills read from a resume, so they would nearly always have counted as missing.
- Answers are asked for in the first person, in two to four plain sentences.

## Consequences

- A review should take about three calls. That is an estimate until it is measured with a real model. A model that asks for one tool at a time still works, only with more calls.
- The trace shows fewer model calls, with more tool calls under each.
- Scores can change a little, because personal qualities no longer count.
