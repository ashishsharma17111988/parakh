# Product direction

## Who it is for

Experienced professionals who are choosy about the next role. Freshers can use it too, but a resume with little in it gives the matcher little to work with, so we design for the experienced case first.

## Two phases

1. **Extension (the assignment).** Review the job you are looking at against your resume. Prepare an application and stop before submit. Everything runs in the browser with the user's own OpenAI key.
2. **Website and discovery (after the assignment).** A small site where a person registers, uploads a resume and sets filters. It finds new roles through legitimate sources and shows the matches in the extension. See ADR 0006. This needs a backend, accounts and a privacy policy, so it is a separate piece of work.

## What other tools get complained about

This comes from Trustpilot, Firefox add-on reviews and review roundups. Several roundups are written by competing vendors, and the Chrome Web Store page we fetched showed no review text. Treat it as a strong hint, not proof.

| Complaint | Seen on | What Parakh does |
| --- | --- | --- |
| Auto apply fills wrong answers, especially salary and visa | LazyApply reviews | Shows every field before filling. Sensitive fields stay empty unless the user saved an answer for that exact question |
| Wrong or missing document attached | LazyApply reviews | The fill report names the file that will be attached |
| Forms skipped or half done, sessions break, Workday is brittle | LazyApply, Simplify | Fewer sites done well. A report button that sends page diagnostics only with consent |
| Annual billing up front, no trial, refund trouble | LazyApply | Free tier, monthly plans, one click cancel (phase 2) |
| High monthly price, billing and cancellation trouble | Jobscan | Same as above, priced for India |
| Vague free score, detail behind a paywall | ATS checker reviews | The full explanation is always free |
| Keyword advice that feels too literal, keyword stuffing | Jobscan, ATS roundups | Each skill match carries a quote from the page. We never suggest adding skills the user does not have |
| Volume does not help | Recruiter commentary | Rank and compare jobs instead of sending more applications |

## Rules that follow from this

- The score is a signal, not a verdict. The popup says so.
- Hard requirements (years of experience, location, work mode, notice period) are checked apart from nice to have skills, so one missing must have is not hidden inside an average.
- Every matched skill carries a short quote from the job text, and a tool checks that the quote really appears in the page. A quote that does not appear is flagged.
- A person approves every submission (ADR 0005).
- LinkedIn bans bots and scraping plug ins. Parakh runs on LinkedIn only when the user clicks, on the page they are viewing, and does nothing in the background. Paste mode works everywhere with no platform risk.

## What we tell users about their API key

This is the wording for the settings screen. It must stay true, so any change to how the key is used changes this text in the same PR.

> Your OpenAI key stays in this browser, encrypted with your passphrase. Parakh has no server and never sees the key or your passphrase. The extension uses the key only to send your review requests to OpenAI when you click. If you forget the passphrase, Parakh cannot recover your data and you can only reset it. You can remove the key at any time.

The encryption protects data stored on disk and data in a copied browser profile. It does not protect against software that already controls your browser while Parakh is unlocked. The settings screen says this too.

The key is never written to logs, never sent anywhere but api.openai.com, and never included in an error message.

## Sources

- https://www.trustpilot.com/review/lazyapply.com
- https://blog.loopcv.pro/lazyapply-review/
- https://resumly.ai/alternatives/lazyapply-alternatives
- https://blog.fastapply.co/is-lazyapply-legit-2026-review (written by a competitor, who says so)
- https://addons.mozilla.org/en-US/firefox/addon/simplify-jobs/reviews
- https://blog.loopcv.pro/jobscan-review-2/
- https://resumly.ai/answers/is-jobscan-worth-it
- https://hireflow.net/blog/is-there-a-real-ats-checker-what-reddit-actually-says
- https://www.linkedin.com/help/linkedin/answer/a1341387
