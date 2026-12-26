import { test } from "node:test";
import assert from "node:assert/strict";
import { createFloating, FLOATING_KEY } from "../../../src/background/floating.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

function setup() {
  const state = { allowed: false, scripts: [], added: [] };
  const saved = {};
  const chromeApi = {
    permissions: { contains: async () => state.allowed },
    tabs: { query: async () => [{ id: 1 }, { id: 2 }] },
    scripting: {
      getRegisteredContentScripts: async () => state.scripts,
      registerContentScripts: async (scripts) => state.scripts.push(...scripts),
      unregisterContentScripts: async () => (state.scripts = []),
      executeScript: async ({ target }) => {
        if (target.tabId === 2) throw new Error("This page cannot be scripted.");
        state.added.push(target.tabId);
      },
    },
  };
  const store = { ...memoryStorage(), set: async (items) => Object.assign(saved, items) };
  return { floating: createFloating({ chromeApi, store }), state, saved };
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
