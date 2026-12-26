import test from "node:test";
import assert from "node:assert/strict";
import { createFollowCard, followCardState, DISMISSED_KEY } from "../../src/popup/follow-card.js";

function element() {
  const listeners = [];
  return {
    addEventListener: (_, listener) => listeners.push(listener),
    click: () => Promise.all(listeners.map((listener) => listener())),
  };
}

async function open({ saved = {} } = {}) {
  let allowed = false;
  const parts = { card: element(), text: element(), action: element(), dismiss: element() };
  const permissions = {
    contains: async () => allowed,
    request: async () => (allowed = true),
    remove: async () => !(allowed = false),
  };
  const store = { get: async () => saved, set: async (items) => Object.assign(saved, items) };
  await createFollowCard({ ...parts, permissions, store });
  return { ...parts, saved };
}

test("access wins over an earlier dismissal", () => {
  assert.equal(followCardState({ allowed: true, dismissed: true }), "on");
  assert.equal(followCardState({ allowed: false, dismissed: true }), "hidden");
  assert.equal(followCardState({ allowed: false, dismissed: false }), "offer");
});

test("allowing turns the offer into Stop following, and stopping offers again", async () => {
  const { card, text, action, dismiss } = await open();
  assert.equal(text.textContent, "Parakh stays on this tab.");
  await action.click();
  assert.equal(action.textContent, "Stop following");
  assert.equal(dismiss.hidden, true);
  await action.click();
  assert.equal(action.textContent, "Follow me across tabs");
  assert.equal(card.hidden, false);
});

test("a dismissed offer stays away", async () => {
  const first = await open();
  await first.dismiss.click();
  assert.equal(first.card.hidden, true);
  assert.equal(first.saved[DISMISSED_KEY], true);
  assert.equal((await open({ saved: first.saved })).card.hidden, true);
});
