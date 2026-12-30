# 0029: Fill presses Add for more jobs and colleges

Status: accepted

## Context

Sites such as Workday show boxes for one job or college and a button that brings the next. Fill could only fill what was on the page, so the person added and filled the rest by hand. ADR 0024 allows Fill to click only a choice being made.

## Decision

- When the person presses Fill or Fill this form, and Your details hold more jobs or colleges than the form has boxes for, Parakh presses that section's button once for each one missing (decided 2026-12-30).
- The sets already shown are filled first. Then one is added and filled, and so on until the saved jobs or colleges run out, so no empty sets pile up (the owner's choice, 2026-12-30). A set keeps the entry it was given for the rest of that fill. No more are added after one that took nothing.
- The button must read as an add button: "+", "Add", "Add another", "Add more", or one of these with a word such as experience or education. A plain "Add" counts only inside a group or under a heading that names work experience or education.
- A button that would send a form, a link to another page and a disabled button are never pressed.
- It stops as soon as a press brings no new set of boxes. It adds nothing while the form names a company or college that is not in Your details, since that may be a saved one spelled another way.

## Consequences

- Entries already on the page are not added again.
- A site that words its button another way, or opens each entry in a pop-up to be saved, gets at most the first one. The rest stay with the person.
