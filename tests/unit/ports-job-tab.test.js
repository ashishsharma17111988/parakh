import { test } from "node:test";
import assert from "node:assert/strict";
import { jobTabs } from "../../src/ports/job-tab.js";

const chromeApi = (front) => ({
  runtime: { getURL: (path) => `chrome-extension://me/${path}` },
  tabs: {
    query: async () => [{ id: 9, url: front }],
    get: async (id) => {
      if (id !== 4) throw new Error("No tab.");
      return { id, url: "https://jobs.test/1" };
    },
  },
});
const inFront = async (url) => (await jobTabs(chromeApi(url)).tabs.query({ active: true }))[0].id;

test("Parakh's own tab stands for the job's tab, and nothing else does", async () => {
  assert.equal(await inFront("chrome-extension://me/popup/tab.html?tab=4"), 4);
  assert.equal(await inFront("chrome-extension://me/popup/tab.html?tab=5"), 9); // that tab is gone
  assert.equal(await inFront("https://jobs.test/popup/tab.html?tab=4"), 9);
});
