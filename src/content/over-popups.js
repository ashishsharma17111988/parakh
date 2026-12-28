// A page's pop-up window (a modal dialog) is drawn over everything else and
// makes the rest of the page dead to clicks. Parakh's icon, panel and Fill box
// move inside it while it is open. A classic script: no imports.

(() => {
  if (globalThis.parakhLift?.()) return;
  const runtime = chrome.runtime;
  globalThis.parakhLift = () => Boolean(runtime.id);

  // Lowest first: the Fill box is drawn over the icon.
  const ORDER = ["parakh-float", "parakh-fill"];
  // The pop-up must not take a press on Parakh for one outside its own form.
  const KEPT = ["pointerdown", "mousedown", "mouseup", "click", "focusin", "keydown"];
  const hosts = new Set();
  const guarded = new WeakSet();
  const page = document.documentElement;

  function guard(host) {
    if (guarded.has(host)) return;
    guarded.add(host);
    for (const type of KEPT)
      host.addEventListener(type, (event) => host.parentNode !== page && event.stopPropagation());
  }

  // moveBefore keeps an open frame as it was, where the browser has it.
  function move(host, place) {
    if (host.isConnected && place.moveBefore) place.moveBefore(host, null);
    else place.append(host);
  }

  // One that has no parent was removed on purpose. One whose pop-up closed
  // still has it, and comes back to the page.
  function known() {
    for (const host of document.querySelectorAll(ORDER.join())) hosts.add(host);
    for (const host of hosts) if (!host.parentNode) hosts.delete(host);
    return [...hosts].sort((a, b) => ORDER.indexOf(a.localName) - ORDER.indexOf(b.localName));
  }

  function lift() {
    if (!runtime.id) return observer.disconnect();
    const popup = [...document.querySelectorAll("dialog:modal")].at(-1);
    const place = popup ?? page;
    let redraw = false; // whatever is above one shown again must be shown again too
    for (const host of known()) {
      guard(host);
      if (host.parentNode !== place) move(host, place);
      if (!popup) {
        host.removeAttribute("popover");
        continue;
      }
      host.popover = "manual";
      if (redraw && host.matches(":popover-open")) host.hidePopover();
      if (!host.matches(":popover-open")) {
        host.showPopover();
        redraw = true;
      }
    }
  }

  const observer = new MutationObserver(lift);
  observer.observe(page, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  lift();
})();
