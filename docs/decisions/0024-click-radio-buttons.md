# 0024: A chosen radio button is clicked

Status: accepted

## Context

Fill set a radio button by changing it and announcing the change. Sites built with React keep their own copy of the answer and only hear a click, so the panel reported a question as filled while the page stayed blank.

## Decision

- Fill clicks the radio option whose text matches the saved answer, then reports it filled only if it is still chosen.
- Where a site draws Yes and No as two buttons, the panel asks the question and Fill presses the answer the person picked or saved (decided 2026-12-27). A button that would send a form is only listed for the person.
- Nothing else is clicked. Submit, Next and Apply buttons and consent boxes stay with the person. A static test allows exactly this one click.

## Consequences

- A page that reacts to choosing an option, for example by showing more questions, now reacts as it would for the person.
