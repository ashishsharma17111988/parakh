# 0027. Press "See more" when the person runs a check

Date: 2026-12-28. Status: accepted.

## Context

Some job pages load or show only the start of a description until "See more" is pressed. A check of that page judges half a job.

## Decision

When the person runs a quick check or an AI review, Parakh presses the controls in the job that say "See more", "Read more", "Show full description", "Expand", "…" and the like, at most five, then reads the page. It never presses a link to somewhere, a button that would send a form, or anything in a sidebar or a list of other jobs. Nothing else presses on a page during a check.

If such a control is still there and the job did not open (its text did not grow and nothing offers to show less), the quick check says the description looks cut off, and an AI review asks before it spends a call.

## Consequences

The page stays opened afterwards, as if the person had pressed it. Sites that word the control another way are not caught, and a page with an unrelated "Show more" that stays may be warned about when the job is in fact whole.
