// Reads the visible text of the tab the user is looking at. Works only after
// the user opened the extension on that tab (activeTab). It never throws; it
// returns { ok, data } or { ok: false, error } like a tool.

import { fail } from "../tools/result.js";
import { extractPageText } from "./extract-page.js";

const READABLE = /^https?:\/\//;
const NO_TAB = "Could not find the current tab. Open the job page in a normal browser tab and try again.";

export function createPageReader({ chromeApi, jobOnly = false }) {
  return async function readPage() {
    let tab;
    try {
      [tab] = await chromeApi.tabs.query({ active: true, lastFocusedWindow: true });
    } catch {
      return fail(NO_TAB);
    }
    if (!tab || tab.id === undefined) return fail(NO_TAB);
    if (!READABLE.test(tab.url ?? "")) {
      return fail(
        "Parakh can only read normal web pages (http or https). Open the job page, or paste the job text into Parakh.",
      );
    }

    try {
      const [injection] = await chromeApi.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractPageText,
        args: [jobOnly],
      });
      const page = injection?.result;
      if (!page || typeof page.text !== "string")
        return fail("The page returned no text. Try again, or paste the job text into Parakh.");
      return {
        ok: true,
        data: {
          title: String(page.title ?? ""),
          url: String(page.url ?? ""),
          text: page.text,
          ...(page.cut && { cut: true }),
        },
      };
    } catch {
      return fail(
        "Parakh could not read this page. Click the Parakh icon while the job page is open, or paste the job text into Parakh.",
      );
    }
  };
}
