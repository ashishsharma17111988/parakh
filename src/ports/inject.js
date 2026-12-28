export async function inject(chromeApi, { tabId, frameId = 0 }, func, args = []) {
  const target = { tabId, ...(frameId && { frameIds: [frameId] }) };
  const [injection] = await chromeApi.scripting.executeScript({ target, func, args });
  return injection?.result;
}

// Puts in the script that keeps Parakh's boxes above a page's pop-up window.
export const OVER_POPUPS = "content/over-popups.js";
export const liftOverPopups = (chromeApi, tabId) =>
  chromeApi.scripting.executeScript({ target: { tabId }, files: [OVER_POPUPS] }).catch(() => {});

export const activeTabId = async (chromeApi) =>
  (await chromeApi.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;
