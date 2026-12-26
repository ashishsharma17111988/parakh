// Parakh opened in a tab of its own still works on the job's tab, named in its
// address. Anything that asks for the tab in front is answered with that one.

// The same page as popup.html under its own name: the browser will not open a
// tab on popup.html, which websites may frame under a changing address.
export const TAB_VIEW = "popup/tab.html?tab=";

export function jobTabs(chromeApi) {
  async function query(filter) {
    const found = await chromeApi.tabs.query(filter);
    const url = found[0]?.url;
    if (!filter.active || !url?.startsWith(chromeApi.runtime.getURL(TAB_VIEW))) return found;
    const id = Number(new URL(url).searchParams.get("tab"));
    try {
      return [await chromeApi.tabs.get(id)];
    } catch {
      return found; // the job's tab has been closed
    }
  }
  return { scripting: chromeApi.scripting, tabs: { query, get: (id) => chromeApi.tabs.get(id) } };
}
