# 0022: Fill attaches the resume file

Status: accepted

## Context

Filling a form left the resume box for the person, although they had already given Parakh that file. Only its text was kept.

## Decision

- The uploaded file is kept, encrypted with the vault, up to 3 MB. Storage allows about 10 MB and the file grows to about twice its size there. A bigger file is not kept, and an older kept one is removed so a form never gets an outdated resume.
- Pressing Fill puts it in the first empty file box whose label or name says resume or CV, not cover letter, and whose accepted types include it. A box that already has a file is left alone. Some sites hide the file box behind their own upload button, with no label on it: the words shown round it, as far up as it is the only field, then say whether it takes a resume. The name of the box's section counts too, however far up, where the box is the section's only field: Workday says "Resume/CV" nowhere else. The panel lists the file name with the other filled answers.
- The file goes from the extension to the page only. It is not sent to the server or a model.
- Settings shows the kept file and can remove it.

## Consequences

- Some sites upload a file as soon as it is chosen, so the website can receive the resume before the person presses Submit. The privacy wording says so.
- Boxes that only take a drag and drop, or that sit in a frame or shadow root, are still the person's to fill.
- People who uploaded a resume before this change need to upload it once more.
