# 0024: A chosen radio button is clicked

Status: accepted

## Context

Fill set a radio button by changing it and announcing the change. Sites built with React keep their own copy of the answer and only hear a click, so the panel reported a question as filled while the page stayed blank.

## Decision

- Fill clicks the radio option whose text matches the saved answer, then reports it filled only if it is still chosen.
- Where a site draws Yes and No as two buttons, the panel asks the question and Fill presses the answer the person picked or saved (decided 2026-12-27). A button that would send a form is only listed for the person.
- A dropdown the site draws itself takes no typed text. Fill opens it, reads its options, and clicks the one that matches the answer (decided 2026-12-27).
- Some sites, such as Workday, draw a dropdown as a button. Fill presses it to open the list, reads the options, and clicks the one that matches. A button that could send a form is left alone (decided 2026-12-28).
- jQuery draws a button over a hidden select; it is opened and picked from the same way. Its box that lists choices only from the arrow beside it has that arrow pressed, which cannot send a form (2026-12-29). A box that suggests as it is typed in gets the answer typed and the suggestion that reads the same clicked. If it suggests only other things, the box is emptied and the question stays with the person (decided 2026-12-28).
- Tick boxes that ask one question (a shared name or fieldset) are shown in the panel, and only the ones the person ticks there are clicked. The pick is never saved, sent to the server or drafted by AI (decided 2026-12-27).
- A lone box, such as consent, is shown in the panel under "For you to agree to", or under "Tick if it applies" when the form does not require it and its words agree to nothing. It is clicked only when the person ticks it there and presses Save (decided 2026-12-27). The pick is never remembered, sent to the server or drafted.
- Apart from the Add button of ADR 0029, nothing else is clicked. Submit, Next and Apply buttons stay with the person. A static test allows exactly these clicks.

## Consequences

- A page that reacts to choosing an option, for example by showing more questions, now reacts as it would for the person.
