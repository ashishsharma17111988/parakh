// Parakh can be a browser pop-up, a panel on the page (framed) or a tab of its
// own. This sets up what differs: the panel gets minimize, open in a tab and
// close, and the page that holds it does the first and last.

import { el, withChildren } from "../ui/dom.js";

export function viewOf(win) {
  if (win.top !== win) return "framed";
  return new URLSearchParams(win.location.search).has("tab") ? "tabbed" : "popup";
}

export function createWindowBar({ win, chromeApi }) {
  const view = viewOf(win);
  const jobTabId = view === "tabbed" ? Number(new URLSearchParams(win.location.search).get("tab")) : null;
  const tell = (message) => win.parent.postMessage(message, "*"); // the content script checks the frame

  // The browser blocks a new tab opened from inside a page's frame, so the
  // background opens it.
  async function openInTab() {
    await chromeApi.runtime.sendMessage({ action: "tab" });
    tell("parakh-minimize");
  }

  const button = (text, label, onClick) => {
    const node = el("button", text, { type: "button", "aria-label": label, title: label });
    node.addEventListener("click", onClick);
    return node;
  };

  return {
    view,
    // Added after the brand bar is drawn, since drawing it empties the header.
    addTo(header) {
      if (view !== "framed") return;
      header.append(
        withChildren(
          el("div", "", { class: "window-bar" }),
          button("\u2013", "Minimize", () => tell("parakh-minimize")),
          button("\u2922", "Open in a new tab", openInTab),
          button("\u00d7", "Close", () => tell("parakh-close-panel")),
        ),
      );
    },
    // After the form is filled, get out of the way so the page can be seen.
    async done() {
      if (view === "framed") return tell("parakh-close");
      if (view === "tabbed") return chromeApi.tabs.update(jobTabId, { active: true });
      return win.close();
    },
  };
}
