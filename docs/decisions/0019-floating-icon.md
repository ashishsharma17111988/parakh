# 0019: Parakh on the page

## Context

The owner wants to open Parakh from the page itself, not only from the toolbar, and chose to have it on all sites once access is allowed. The toolbar icon should open the same thing.

## Decision

- While the optional access to all websites is allowed (the one following uses, ADR 0017), `background/floating.js` registers `content/floating.js`. Taking the access back removes the icon. Nothing new is asked at install.
- The icon sits in the bottom right corner, and the Fill box moves up to sit just above it.
- The icon opens `popup/popup.html` in a frame on the page, so there is one interface to keep. It has three buttons in its header: minimize (a click outside does the same, and keeps the panel until the page's address changes), open in a new tab, and close. Close takes the icon off that address until the toolbar icon is clicked. The icon itself shows a small close button on hover or keyboard focus, which does the same.
- While access is allowed, the toolbar icon has no pop-up on web pages, so its click reaches the background, which tells the page to show the panel. Elsewhere, and on pages the browser keeps closed to extensions, the usual pop-up opens. Where the browser cannot open that from code, Parakh opens in a tab.
- The tab view is `popup/tab.html?tab=N`, a copy of the popup's page (a test keeps them equal). The browser will not open a tab on a page listed with `use_dynamic_url`. It works on job tab N through `ports/job-tab.js`, and shows its links in full instead of a menu.
- That page is web accessible, with `use_dynamic_url`, so its address changes each browser session.
- The button and frame sit in a closed shadow root whose own styles beat the page's, and only a real click opens the panel.

## Consequences

- A website can tell that Parakh is installed, because it can see the added element.
- A hostile page could try to draw over the panel to steer a click. It cannot read the panel. Nothing in it submits an application.
- The popup cannot act on its own frame, so it sends the page one of three fixed messages: minimize, close, or done filling. The content script takes them only from its own frame.
- A new tab cannot be opened from inside a page's frame, so the panel asks the background to do it.

Added 2026-12-27: closing now lasts. The icon stays away from that address, across reloads and with Follow me on, until the toolbar icon is clicked there. Local storage keeps a SHA-256 fingerprint of each such address, the last 200, never the address. An http page cannot make one, so there a close lasts until the page loads again.

Changed 2026-12-29 (chosen by the owner): a close now covers the whole site, so it stays away from a site such as YouTube. On job sites (`JOB_SITES` in `background/job-sites.js`) it still covers one address, because the next page is another job. The worker puts that list in local storage, since the icon's script cannot import it. Clicking the toolbar icon on the site brings it back.

Added 2026-12-27: the person can drag the icon, or move it with the arrow keys, when it covers something. Its place is kept in local storage as two numbers, used on every site.
