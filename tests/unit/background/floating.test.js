import { test } from "node:test";
import assert from "node:assert/strict";
import { createFloating } from "../../../src/background/floating.js";
import { FLOATING_KEY } from "../../../src/tools/floating-keys.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

function setup() {
  const state = { allowed: false, scripts: [], added: [], popups: {}, views: [], opened: 0, listening: true };
  const saved = {};
  const chromeApi = {
    permissions: { contains: async () => state.allowed },
    tabs: {
      query: async () => [
        { id: 1, url: "https://a.test/" },
        { id: 2, url: "https://b.test/" },
        { id: 3, url: "chrome://newtab/" },
      ],
      sendMessage: async () => {
        if (!state.listening) throw new Error("No listener.");
        state.opened++;
      },
      create: async ({ url }) => state.views.push(url),
    },
    action: {
      setPopup: async ({ tabId, popup }) => {
        if (tabId === state.gone) throw new Error(`No tab with id: ${tabId}.`);
        state.popups[tabId] = popup;
      },
      openPopup: async () => {
        throw new Error("Not now.");
      },
    },
    runtime: { getURL: (path) => `chrome-extension://me/${path}` },
    scripting: {
      getRegisteredContentScripts: async () => state.scripts,
      registerContentScripts: async (scripts) => state.scripts.push(...scripts),
      updateContentScripts: async (scripts) => (state.scripts = scripts),
      unregisterContentScripts: async () => (state.scripts = []),
      executeScript: async ({ target }) => {
        if (target.tabId === 2) throw new Error("This page cannot be scripted.");
        state.added.push(target.tabId);
      },
    },
  };
  const store = { ...memoryStorage(), set: async (items) => Object.assign(saved, items) };
  chromeApi.tabs.get = async (id) => ({ id, url: "https://a.test/" });
  const session = { set: async (items) => Object.assign(saved, items) };
  return { floating: createFloating({ chromeApi, store, session }), state, saved };
}

test("the icon is registered only while access to all websites is allowed", async () => {
  const { floating, state, saved } = setup();
  await floating.sync();
  assert.deepEqual(state.scripts, []);
  assert.equal(saved[FLOATING_KEY], false);

  state.allowed = true;
  await Promise.all([floating.sync(), floating.sync()]);
  assert.equal(state.scripts.length, 1);
  assert.equal(saved[FLOATING_KEY], true);
  assert.ok(state.added.includes(1)); // a tab already open gets it too

  state.allowed = false;
  await floating.sync();
  assert.deepEqual(state.scripts, []);
  assert.equal(saved[FLOATING_KEY], false);
});

test("the toolbar icon opens the panel on web pages only while access is allowed", async () => {
  const { floating, state } = setup();
  state.allowed = true;
  await floating.sync();
  assert.equal(state.popups[1], "");
  assert.equal(state.popups[3], "popup/popup.html");
  await floating.onUpdated(4, { status: "complete" }, { id: 4, url: "http://c.test/" });
  assert.equal(state.popups[4], "");
  state.allowed = false;
  await floating.sync();
  assert.equal(state.popups[1], "popup/popup.html");
});

test("a page without the script gets it, and one the browser keeps closed opens Parakh in a tab", async () => {
  const { floating, state } = setup();
  await floating.open({ id: 1 });
  assert.equal(state.opened, 1);
  state.listening = false;
  await floating.open({ id: 1 });
  assert.ok(state.added.includes(1));
  await floating.open({ id: 2 }); // cannot be scripted
  assert.equal(state.popups[2], "popup/popup.html");
  assert.deepEqual(state.views, [
    "chrome-extension://me/popup/tab.html?tab=1",
    "chrome-extension://me/popup/tab.html?tab=2",
  ]);
});

test("a tab that closes while being set up is not an error", async () => {
  const { floating, state } = setup();
  state.allowed = true;
  state.gone = 9;
  await floating.onUpdated(9, { status: "loading" }, { id: 9, url: "https://gone.test/" });
});

test("a review asked on the page opens the panel there, and is remembered for it", async () => {
  const { floating, state, saved } = setup();
  state.allowed = true;
  assert.deepEqual(await floating.review(1), { ok: true });
  assert.equal(saved.reviewAsked, 1);
  assert.equal(state.opened, 1);
  assert.deepEqual(state.views, []);
});

test("without access to all websites a review gets Parakh's own view, not the panel", async () => {
  const { floating, state } = setup();
  await floating.review(1);
  assert.equal(state.opened, 0);
  assert.deepEqual(state.added, []); // nothing is put on the page
  assert.deepEqual(state.views, ["chrome-extension://me/popup/tab.html?tab=1"]);
});
