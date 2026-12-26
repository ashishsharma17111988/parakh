// The floating Parakh icon on web pages. It exists only while the person has
// allowed access to all websites, the same access as following (ADR 0019).

import { FOLLOW_ORIGINS } from "./follow.js";

export const FLOATING_KEY = "floatingIcon"; // local: icons already on pages watch this
const SCRIPT = { id: "floating-icon", js: ["content/floating.js"] };

export function createFloating({ chromeApi, store }) {
  // Tabs that were open before access was given need the script put in once.
  async function addToOpenTabs() {
    const tabs = await chromeApi.tabs.query({ url: FOLLOW_ORIGINS });
    const add = ({ id }) => chromeApi.scripting.executeScript({ target: { tabId: id }, files: SCRIPT.js });
    await Promise.allSettled(tabs.map(add)); // some pages the browser keeps closed
  }

  async function update() {
    const allowed = await chromeApi.permissions.contains({ origins: FOLLOW_ORIGINS });
    await store.set({ [FLOATING_KEY]: allowed });
    const registered = (await chromeApi.scripting.getRegisteredContentScripts({ ids: [SCRIPT.id] })).length > 0;
    if (allowed && !registered) {
      await chromeApi.scripting.registerContentScripts([
        { ...SCRIPT, matches: FOLLOW_ORIGINS, runAt: "document_idle" },
      ]);
    }
    if (!allowed && registered) await chromeApi.scripting.unregisterContentScripts({ ids: [SCRIPT.id] });
    if (allowed) await addToOpenTabs();
  }

  // One change at a time, so the script is never registered twice.
  let last = Promise.resolve();
  return { sync: () => (last = last.then(update, update)) };
}
