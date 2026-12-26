# 0017: Follow the person to company sites, if they turn it on

Status: accepted

## Context

Apply on a job site often opens the company's own website in a new tab. `activeTab` does not reach it, so Parakh lost track of the job until the person clicked its icon. The owner chose to have it appear there by itself, which needs access to all websites.

## Decision

- The access is an optional host permission (`http://*/*`, `https://*/*`). Nothing is asked at install. A card at the top of the popup offers it once ("Follow me across tabs") and, once allowed, offers Stop following. The offer can be dismissed. A switch on the Settings home page, off at first, does the same. Stopping or turning the switch off gives the access back. The owner chose this over asking at install, which would show the all websites warning to everyone.
- With it, the worker acts only on a tab opened from a tab showing a reviewed job, on a different website, and on tabs opened from that one. It shows the job there with a Fill button and marks it applying.
- No page is read for this beyond the opener's address and title. Filling and the applied check work as before, on a press and with a yes or no.

## Consequences

- Chrome's prompt says Parakh can read and change data on all websites. That is true while the switch is on, even though the code uses little of it.
- A store review will look at this permission closely.
- A job site that opens the company's page in the same tab is not followed.
- ADR 0015's "same website" limit still holds while the switch is off.
