# 0016: Keep reviews, and let the person decide which skills count

Status: accepted

## Context

Opening the same job again repeated every model call. The score also missed skills the person has but had not listed, and typing the list by hand was tedious.

## Decision

- The last rating of a job page is kept, encrypted, and shown again with no model call. Review again asks for a fresh one.
- After a changed resume or LinkedIn profile is saved, the model picks out the skills it names, through a tool. If settings was closed, this happens the next time it opens.
- A missing skill that probably follows from one in the profile may be shown as a hint. A hint never counts toward the score until the person adds it with +.
- After + or × the score is worked out again in the extension with the same weights as `match_skills`, so it needs no model call. Only the pressed skill moves; the next review also matches other spellings of it.
- A skill that is not in the resume or LinkedIn text can be removed with ×.

## Consequences

- Cost stays low, and a saved rating can be older than the posting or the profile until Review again.
- The score only counts what the person or their profile states.
