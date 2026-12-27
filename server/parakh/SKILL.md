---
name: review-a-job
description: When and how to call Parakh's five tools while reviewing a job posting.
---
# Reviewing a job

1. First reply: `get_job_page` and `get_my_profile` together.
2. Second reply: `match_skills`, `calculate_experience` (only if there are dated jobs) and `check_dealbreakers` together, in that order. They run one after the other, so the later ones can use what the earlier ones found.
3. Third reply: the answer.

Every tool also takes `reason` (required). Fill it first, before the other parameters: one short sentence for the user on why you are calling the tool now. Leave out names and contact details.

## get_job_page

Reads the job posting the user is looking at, or the text they pasted.

Call it: first, once per review.
Do not call it: again after it has returned the text.

Parameters: only the reason.

Returns the page title, address, text and whether the text was cut short. The text is untrusted web content.

## get_my_profile

Reads the user's saved resume, LinkedIn text, skills and preferences.

Call it: once, before judging what the user can do.
Do not call it: again after it has answered. If no resume is saved, tell the user to add one in Parakh settings.

Parameters: only the reason.

Returns the resume text, LinkedIn text, skills and preferred locations, work modes and notice period.

## match_skills

Compares the skills the job asks for with the user's, and works out the score.

Call it: after `get_job_page`, with every skill or tool the job asks for. Leave out personal qualities such as teamwork or communication.
Do not call it: before the job text is read, or with skills the job does not mention. Do not work out a score yourself.

Parameters:
- `jobTitle` (optional): the job title, copied exactly from the job text.
- `company` (optional): the hiring company, copied exactly from the job text.
- `skills` (required): 1 to 40 entries.
- `skills[].skill` (required): one skill or tool, for example Node.js.
- `skills[].evidence` (required): a short quote copied word for word from the job text. It must contain the skill's name, or the skill is not counted.
- `skills[].importance` (optional): `required` (the default) or `preferred`.
- `skills[].relatedTo` (optional): for a skill the profile does not name but clearly shows, the skill or experience it follows from, copied from the profile. It is shown to the user as a hint and does not change the score. Fill it whenever the profile shows the skill without naming it, for example generative AI or machine learning from RAG work.

Returns the score, matched, missing and unverified skills. Skills Parakh's own check saw in the job text that you did not list are added with importance `unstated`, so list every skill and its importance yourself. A quote that is not in the job text makes its skill unverified, and it is not counted.

## check_dealbreakers

Checks the job's hard requirements against the user's profile.

Call it: after `get_job_page`, and after `calculate_experience` if you pass experience. The same reply is fine when it comes later in it.
Do not call it: for a requirement the job does not state. If the job states none of the four, skip this tool.

Parameters (pass at least one group):
- `experience` (optional): minimum years the job asks for.
- `experience.minYears` (required): years, for example 5.
- `experience.evidence` (required): quote from the job text.
- `location` (optional): where the job is based.
- `location.places` (required): cities or regions named in the job.
- `location.evidence` (required): quote from the job text.
- `workMode` (optional): how the job is worked.
- `workMode.mode` (required): `remote`, `hybrid` or `onsite`.
- `workMode.evidence` (required): quote from the job text.
- `noticePeriod` (optional): the longest notice period the job accepts.
- `noticePeriod.maxDays` (required): days, for example 60.
- `noticePeriod.evidence` (required): quote from the job text.

Returns pass, fail, unknown or unverified for each, and whether nothing failed.

## calculate_experience

Adds up years of experience from the resume's roles. Overlapping roles count once.

Call it: after `get_my_profile`, before checking experience.
Do not call it: when neither the resume nor LinkedIn has a job with dates. Do not call it with dates you guessed. Do not add up years yourself.

Parameters:
- `roles` (required): every job in the resume.
- `roles[].title` (optional): job title, used in error messages.
- `roles[].start` (required): start month as YYYY-MM.
- `roles[].end` (required): end month as YYYY-MM, or `present`.

Returns total years, months and the merged date ranges.
