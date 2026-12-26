# 0019: A floating icon that opens Parakh on the page

## Context

The owner wants to open Parakh from the page itself, not only from the toolbar, and chose to have it on all sites once access is allowed.

## Decision

- While the optional access to all websites is allowed (the one following uses, ADR 0017), `background/floating.js` registers `content/floating.js`. Taking the access back removes the icon. Nothing new is asked at install.
- The icon opens `popup/popup.html` in a frame on the page, so there is one interface to keep. A click outside, or the cross, minimizes it to the icon and keeps it until the page's address changes.
- That page is web accessible, with `use_dynamic_url`, so its address changes each browser session.
- The button and frame sit in a closed shadow root whose own styles beat the page's, and only a real click opens the panel.

## Consequences

- A website can tell that Parakh is installed, because it can see the added element.
- A hostile page could try to draw over the panel to steer a click. It cannot read the panel. Nothing in it submits an application.
- The popup cannot close its own frame, so it sends the page one fixed message asking to be closed.
