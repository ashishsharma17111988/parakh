# 0026: Say on the page that a job is done with

## Context

The popup already says that a job was applied to, skipped or closed, but only once it is opened. The owner wants to see this on the job's page without pressing anything, and approved a drawing of it.

## Decision

- While the optional access to all websites is allowed (ADR 0017), each tab's address and title are compared with the finished jobs in the tracker. A match shows a box on the page saying which, with Undo for skipped and closed.
- A job that was only rated is not shown, though the tracker files it under skipped. Only one the person pressed Skip on counts.
- The page's text is read only when the address or title already matches, to find the company name. Nothing leaves the browser.

- A site's own "Applied" button, with no "Apply" beside it, marks the job applied. It is looked for when the popup opens, and on the page of a job already in the tracker.

## Consequences

- Without that access there is no notice, since the browser does not let Parakh see the page until its icon is pressed.
- While Parakh is locked there is no notice, since the tracker cannot be read.
- A site whose title does not name the job, and whose address is not the one saved, gets no notice. The popup still says it.
- The wording shown to users about following (`docs/product.md`, settings) says this.
