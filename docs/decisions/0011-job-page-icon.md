# 0011: Light the icon on job pages

Status: accepted

## Context

People should see where Parakh can help without opening it on every page.

## Decision

Add the `declarativeContent` permission. Parakh gives Chrome a list of job posting addresses (`background/job-sites.js`) and a lit icon. Chrome matches them itself. There is no content script, no new host permission and no permission warning, and the extension is never told which pages you visit.

## Consequences

Only the listed sites light up. A company's own careers page stays light green, and Parakh still works there when clicked. Catching those would need permission to read every page, which we have not taken.
