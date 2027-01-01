# Product direction

## Who it is for

Experienced professionals who are choosy about the next role. Freshers can use it too, but a resume with little in it gives the matcher little to work with, so we design for the experienced case first.

## Two phases

1. **Extension.** Review the job you are looking at against your resume. Prepare an application and stop before submit. The agent runs on a small Python server on the user's computer with the model service and key they choose (ADR 0010, 0013).
2. **Website and discovery (later).** A small site where a person registers, uploads a resume and sets filters. It finds new roles through legitimate sources and shows the matches in the extension. See ADR 0006. This needs a backend, accounts and a privacy policy, so it is a separate piece of work.

## What other tools get complained about

This comes from Trustpilot, Firefox add-on reviews and review roundups. Several roundups are written by competing vendors, and the Chrome Web Store page we fetched showed no review text. Treat it as a strong hint, not proof.

| Complaint | Seen on | What Parakh does or plans to do |
| --- | --- | --- |
| Auto apply fills wrong answers, especially salary and visa | LazyApply reviews | Says after filling what AI wrote and what is left. Sensitive fields stay empty unless the user saved an answer for that exact question |
| Wrong or missing document attached | LazyApply reviews | Parakh attaches only the resume file you uploaded, when you press Fill, and lists it so you can check it (ADR 0022) |
| Forms skipped or half done, sessions break, Workday is brittle | LazyApply, Simplify | Fewer sites done well. Planned: a report button that sends page diagnostics only with consent |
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

## What we tell users about their data

This is the wording for the settings screen. It must stay true, so any change to where data goes changes this text in the same PR, and `privacy-policy.md` with it. Each engine has its own (ADR 0028), and settings shows only the one that applies.

The browser engine, which is the store build:

> - Your resume, LinkedIn profile, skills, preferences, details, saved answers, jobs, ratings, what you write about skills and your AI key are stored in this browser, encrypted with your passphrase. If you forget the passphrase, Parakh cannot recover them and you can only reset it.
> - AI features run in this browser. They send what they need straight to the AI service you chose, with your key. If you chose a model that runs on this computer, it stays here.
> - Review with AI sends the job page, your resume, LinkedIn profile, skills and preferences.
> - Saving a changed resume or LinkedIn profile sends your profile and preferences to find your skills and, until you have approved your details, to draft them. Refine with AI sends them again, with the answers on screen. Asking for a resume line sends what you typed about the skill.
> - Fill works in this browser and sends nothing to the AI service. Draft with AI sends the form's questions, what you wrote in their boxes, your profile, preferences, details and saved answers. Salary, visa and notice period answers you saved on a form are left out.
> - What is already typed in a form is not sent. To match your colleges and jobs to it, Parakh reads the college or company name typed there, and that stays in this browser.
> - Fill attaches the resume file you uploaded, so that website gets it, sometimes before you press Submit. The file is not sent to the AI service.
> - If you turn on Follow me, your browser lets Parakh read all websites. It puts a Parakh button on web pages and checks their addresses and titles here. It reads a page's text only when it may be one of your jobs or an application you opened from one. Nothing is sent until you use an AI feature.

The server engine:

> Reviews run on the Parakh server, which you start on this computer. Your resume, saved jobs, the ratings of job pages you reviewed and what you write about skills are stored in this browser, encrypted with your passphrase. When you review a job, the page text and your profile go to that server, which sends what the model asks for to the model you chose here or in its .env file, such as OpenAI, Claude, Grok, Gemini, OpenRouter, Ollama or another compatible service. A key you enter here is stored encrypted in this browser and passed to that server with each request. When you save a changed resume or LinkedIn profile, it is sent the same way to pick out your skills. Until you have approved your details, a changed resume or LinkedIn profile is also sent to draft them, and when you press Refine with AI, your profile and the standard answers on screen are sent. If you ask for a resume line, what you typed about the skill goes there too. When you press Fill on an application form, the form's questions, your profile and your saved details go to that server to work out what to type, and on to the model, with anything you wrote in a question's box in Parakh, only if you then press a Draft with AI button. Answers you save on a form stay here, encrypted, and go with them; salary, visa and notice period answers never reach the model. What is already typed in the form is not sent. To give each college and job on a form its own details, Parakh reads the college or company name typed there, and that stays in this browser. A resume file you upload is kept here too, encrypted. Pressing Fill attaches it to the form, so that website gets it, sometimes before you press Submit. The file is not sent to the Parakh server or the model. If you turn on Follow me, your browser lets Parakh read all websites; it puts a Parakh button on web pages, tells you on a job's page if you applied to it, skipped it or found it closed (reading the page only when its address or title points at such a job), otherwise acts only when you use it there or on a tab opened from a job you reviewed, and sends nothing until you ask it to. If you forget the passphrase, Parakh cannot recover your data and you can only reset it.

The encryption protects data stored on disk and data in a copied browser profile. It does not protect against software that already controls your browser while Parakh is unlocked. The settings screen says this too.

A model key lives in the server's `.env` file, where it is plain text, or encrypted in the browser when entered in settings (ADR 0013). It is never written to logs, is only sent to the service it belongs to, and is never included in an error message.

## Contact

The developer is UVAS Solutions. The About page explains what Parakh does, in tabs, and gives support@uvassolutions.com under each. Security and privacy gives it for questions about data.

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
