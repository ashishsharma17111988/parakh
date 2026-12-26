# 0018: Keys and personal details stay out of the trace and the logs

Status: accepted

## Context

The trace page and the server window exist to check how a rating was made. Both could keep things that are not needed for that: what the model wrote about the person, past job titles, preferences, a Gmail page title with an email address in it, a job link carrying a sign-in token, and crash messages that quote the data being read.

## Decision

- The job is shown: its title, address and text. It is what the person opens the trace to check.
- Personal details and keys are replaced with a "hidden" label, and the trace page says what that means.
- The extension does this as it builds the record (`tools/privacy.js`), so the stored trace never holds them. It uses patterns for keys, tokens, emails, phone numbers and ID numbers, and the person's saved name, contact details, employer, city and preferred places.
- The server window prints the job with the same patterns applied, tool names and sizes. A crash is logged as its kind and place, without its message. A refused request is answered without repeating what was sent.
- `python -m parakh.debug --resume` prints the same short form. Only the built-in sample is printed in full.

## Consequences

- Masking cannot be complete. A detail with no recognisable shape that was never saved, such as a street address the model repeats, can still show. The trace stays in memory only and is cleared when the browser closes.
- A number or a name in a job advert that looks like a contact detail is hidden too.
- To see a whole request with your own data, stop in the debugger (`p messages`). Nothing writes it out.
- The popup's own record, the tracker and saved reviews are unchanged: they need the real address, and the last two are encrypted.
