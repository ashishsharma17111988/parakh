# 0024: A chosen radio button is clicked

Status: accepted

## Context

Fill set a radio button by changing it and announcing the change. Sites built with React keep their own copy of the answer and only hear a click, so the panel reported a question as filled while the page stayed blank.

## Decision

- Fill clicks the radio option whose text matches the saved answer, then reports it filled only if it is still chosen.
- Nothing else is clicked. Submit, Next, Apply, Yes and No buttons and consent boxes stay with the person. A static test allows exactly this one click.

## Consequences

- A page that reacts to choosing an option, for example by showing more questions, now reacts as it would for the person.
