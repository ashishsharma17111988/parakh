// Parakh on the page: the floating icon, and the toolbar icon opening the same
// panel. Both exist only while the person has allowed access to all websites,
// the same access as following (ADR 0019).

import { TAB_VIEW } from "../ports/job-tab.js";
import { FOLLOW_ORIGINS } from "./follow.js";

export const FLOATING_KEY = "floatingIcon"; // local: icons already on pages watch this
const SCRIPT = { id: "floating-icon", js: ["content/floating.js"] };
const POPUP = "popup/popup.html";

export function createFloating({ chromeApi, store }) {
  const allowed = () => chromeApi.permissions.contains({ origins: FOLLOW_ORIGINS });
  const inject = (tabId) => chromeApi.scripting.executeScript({ target: { tabId }, files: SCRIPT.js });

  // With no pop-up set for a web page, the toolbar click comes to us instead.
  // A tab can close while we work on it, which is nothing to report.
  const setPopup = (tab, popup) => chromeApi.action.setPopup({ tabId: tab.id, popup }).catch(() => {});
  const pointAt = (tab, on) => setPopup(tab, on && /^https?:/.test(tab.url ?? "") ? "" : POPUP);

  async function update() {
    const on = await allowed();
    await store.set({ [FLOATING_KEY]: on });
    const registered = (await chromeApi.scripting.getRegisteredContentScripts({ ids: [SCRIPT.id] })).length > 0;
    if (on && !registered) {
      await chromeApi.scripting.registerContentScripts([
        { ...SCRIPT, matches: FOLLOW_ORIGINS, runAt: "document_idle" },
      ]);
    }
    if (!on && registered) await chromeApi.scripting.unregisterContentScripts({ ids: [SCRIPT.id] });
    const tabs = await chromeApi.tabs.query({});
    // Tabs open before access was given need the script put in once.
    // Some pages the browser keeps closed, so one failure does not stop the rest.
    await Promise.allSettled(tabs.map((tab) => pointAt(tab, on)));
    if (on) await Promise.allSettled(tabs.filter((tab) => /^https?:/.test(tab.url ?? "")).map((tab) => inject(tab.id)));
  }

  // Parakh in a tab of its own, for the job on this one.
  async function openTab(tabId) {
    await chromeApi.tabs.create({ url: chromeApi.runtime.getURL(TAB_VIEW + tabId) });
    return { ok: true };
  }

  // One change at a time, so the script is never registered twice.
  let last = Promise.resolve();

  return {
    openTab,
    sync: () => (last = last.then(update, update)),

    // A new page resets what the toolbar icon does.
    async onUpdated(tabId, change, tab) {
      if (change.status && (await allowed())) await pointAt(tab, true);
    },

    // The toolbar icon was clicked on a web page.
    async open(tab) {
      const send = () => chromeApi.tabs.sendMessage(tab.id, { parakh: "open" });
      try {
        return await send();
      } catch {
        try {
          await inject(tab.id);
          return await send();
        } catch {
          // A page the browser keeps closed, such as its web store.
          await setPopup(tab, POPUP);
          try {
            await chromeApi.action.openPopup();
          } catch {
            await openTab(tab.id);
          }
        }
      }
    },
  };
}
