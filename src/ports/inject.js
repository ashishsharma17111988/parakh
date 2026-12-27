// Runs a function inside a tab's page, and finds the tab in front.

export async function inject(chromeApi, { tabId, frameId = 0 }, func, args = []) {
  const target = { tabId, ...(frameId && { frameIds: [frameId] }) };
  const [injection] = await chromeApi.scripting.executeScript({ target, func, args });
  return injection?.result;
}

export const activeTabId = async (chromeApi) =>
  (await chromeApi.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;
