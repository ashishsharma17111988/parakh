import { test } from "node:test";
import assert from "node:assert/strict";
import { activeTabId, inject } from "../../../src/ports/inject.js";

function fakeChrome({ tabs = [{ id: 7 }] } = {}) {
  const calls = [];
  return {
    calls,
    tabs: { query: async () => tabs },
    scripting: {
      executeScript: async (details) => {
        calls.push(details);
        return [{ result: "done" }];
      },
    },
  };
}

test("inject runs the function in the tab's page and gives back its result", async () => {
  const chromeApi = fakeChrome();
  const func = () => {};
  assert.equal(await inject(chromeApi, { tabId: 7 }, func, [1]), "done");
  assert.deepEqual(chromeApi.calls, [{ target: { tabId: 7 }, func, args: [1] }]);
});

test("inject reaches a frame only when one is named", async () => {
  const chromeApi = fakeChrome();
  await inject(chromeApi, { tabId: 7, frameId: 3 }, () => {});
  assert.deepEqual(chromeApi.calls[0].target, { tabId: 7, frameIds: [3] });
});

test("the tab in front, or none", async () => {
  assert.equal(await activeTabId(fakeChrome()), 7);
  assert.equal(await activeTabId(fakeChrome({ tabs: [] })), undefined);
});
