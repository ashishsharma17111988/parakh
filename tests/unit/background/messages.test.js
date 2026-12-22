import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIONS, handleMessage } from "../../../src/background/messages.js";

const self = "abc123";

test("ping from this extension answers pong", () => {
  const reply = handleMessage({ action: ACTIONS.PING }, { id: self }, self);
  assert.deepEqual(reply, { ok: true, data: { pong: true } });
});

test("a message from another extension is rejected", () => {
  const reply = handleMessage({ action: ACTIONS.PING }, { id: "other" }, self);
  assert.equal(reply.ok, false);
  assert.match(reply.error, /did not come from this extension/);
});

test("a message with no sender is rejected", () => {
  const reply = handleMessage({ action: ACTIONS.PING }, undefined, self);
  assert.equal(reply.ok, false);
});

test("an unknown action is rejected and the error lists the allowed ones", () => {
  const reply = handleMessage({ action: "deleteEverything" }, { id: self }, self);
  assert.equal(reply.ok, false);
  assert.match(reply.error, /Unknown action "deleteEverything"/);
  assert.match(reply.error, /Allowed actions: ping/);
});

test("a very long action name is cut in the error", () => {
  const reply = handleMessage({ action: "x".repeat(500) }, { id: self }, self);
  assert.ok(reply.error.length < 200);
});

test("a message that is not an object is rejected", () => {
  for (const bad of [null, undefined, "ping", 42]) {
    const reply = handleMessage(bad, { id: self }, self);
    assert.equal(reply.ok, false);
    assert.match(reply.error, /must be an object/);
  }
});
