import test from "node:test";
import assert from "node:assert/strict";
import { createPageReader } from "../../../src/ports/page-reader.js";
import { extractPageText } from "../../../src/ports/extract-page.js";

function fakeChrome({ tabs = [{ id: 7, url: "https://jobs.example/1" }], inject } = {}) {
  const calls = [];
  return {
    calls,
    tabs: {
      query: async (q) => {
        calls.push(q);
        return tabs;
      },
    },
    scripting: {
      executeScript:
        inject ??
        (async (o) => {
          calls.push(o);
          return [{ result: { title: "T", url: "https://jobs.example/1", text: "hello" } }];
        }),
    },
  };
}

test("reads the active tab through scripting", async () => {
  const chromeApi = fakeChrome();
  const r = await createPageReader({ chromeApi })();
  assert.deepEqual(r, { ok: true, data: { title: "T", url: "https://jobs.example/1", text: "hello" } });
  assert.deepEqual(chromeApi.calls[0], { active: true, lastFocusedWindow: true });
  assert.equal(chromeApi.calls[1].target.tabId, 7);
  assert.equal(chromeApi.calls[1].func, extractPageText);
});

test("refuses pages that are not http or https", async () => {
  for (const url of ["chrome://extensions", "file:///a.html", undefined]) {
    const r = await createPageReader({ chromeApi: fakeChrome({ tabs: [{ id: 1, url }] }) })();
    assert.equal(r.ok, false);
    assert.match(r.error, /paste/);
  }
});

test("helpful errors when there is no tab or injection fails", async () => {
  assert.match((await createPageReader({ chromeApi: fakeChrome({ tabs: [] }) })()).error, /current tab/);
  const failing = fakeChrome({
    inject: async () => {
      throw new Error("Cannot access contents of the page");
    },
  });
  const r = await createPageReader({ chromeApi: failing })();
  assert.equal(r.ok, false);
  assert.match(r.error, /Click the Parakh icon/);
  const empty = fakeChrome({ inject: async () => [{ result: null }] });
  assert.equal((await createPageReader({ chromeApi: empty })()).ok, false);
});
