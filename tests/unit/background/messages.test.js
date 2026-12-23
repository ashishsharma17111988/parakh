import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIONS, handleMessage } from "../../../src/background/messages.js";
import { createKeyStore } from "../../../src/background/key-store.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const self = "abc123";
const KEY = "sk-proj-abcdefghijklmnopqrstuvwxyz";
const fakeRuns = () => ({
  start: async (input) => ({ ok: true, data: input }),
  cancel: async () => ({ ok: true }),
  current: async () => ({ id: "r1" }),
});
const deps = () => ({ keyStore: createKeyStore(memoryStorage()), captureLinkedIn: async () => ({ ok: true, data: { characters: 5 } }), runs: fakeRuns(), saveJob: async (choice) => ({ ok: true, data: choice }) });

test("run actions reach the run controller, and only the pasted text is passed on", async () => {
  const ask = (m) => handleMessage(m, { id: self }, self, deps());
  assert.deepEqual(await ask({ action: ACTIONS.START_RUN, pastedText: "job", extra: 1 }), { ok: true, data: { pastedText: "job" } });
  assert.deepEqual(await ask({ action: ACTIONS.CANCEL_RUN }), { ok: true });
  assert.deepEqual(await ask({ action: ACTIONS.GET_RUN }), { ok: true, data: { run: { id: "r1" } } });
  assert.deepEqual(await ask({ action: ACTIONS.SAVE_JOB, score: 100 }), { ok: true, data: "saved" });
  assert.deepEqual(await ask({ action: ACTIONS.SKIP_JOB }), { ok: true, data: "skipped" });
  assert.deepEqual(await ask({ action: ACTIONS.APPLY_JOB }), { ok: true, data: "applying" });
});

test("a message from another extension is rejected", async () => {
  const reply = await handleMessage({ action: ACTIONS.KEY_STATUS }, { id: "other" }, self, deps());
  assert.equal(reply.ok, false);
  assert.match(reply.error, /did not come from this extension/);
});

test("a message with no sender is rejected", async () => {
  const reply = await handleMessage({ action: ACTIONS.KEY_STATUS }, undefined, self, deps());
  assert.equal(reply.ok, false);
});

test("an unknown action is rejected and the error lists the allowed ones", async () => {
  const reply = await handleMessage({ action: "deleteEverything" }, { id: self }, self, deps());
  assert.equal(reply.ok, false);
  assert.match(reply.error, /Unknown action "deleteEverything"/);
  assert.match(reply.error, /Allowed actions: key_status, save_key, remove_key, capture_linkedin, start_run, cancel_run, get_run, save_job/);
});

test("a very long action name is cut in the error", async () => {
  const reply = await handleMessage({ action: "x".repeat(500) }, { id: self }, self, deps());
  assert.ok(reply.error.length < 200);
});

test("a message that is not an object is rejected", async () => {
  for (const bad of [null, undefined, "ping", 42]) {
    const reply = await handleMessage(bad, { id: self }, self, deps());
    assert.equal(reply.ok, false);
    assert.match(reply.error, /must be an object/);
  }
});

test("key actions save, report and remove without ever returning the key", async () => {
  const d = deps();
  const ask = (m) => handleMessage(m, { id: self }, self, d);
  assert.deepEqual(await ask({ action: ACTIONS.KEY_STATUS }), { ok: true, data: { saved: false } });
  const saved = await ask({ action: ACTIONS.SAVE_KEY, key: KEY });
  assert.equal(saved.ok, true);
  assert.ok(!JSON.stringify(saved).includes(KEY));
  assert.deepEqual(await ask({ action: ACTIONS.KEY_STATUS }), { ok: true, data: { saved: true } });
  assert.equal((await ask({ action: ACTIONS.SAVE_KEY, key: "nope" })).ok, false);
  await ask({ action: ACTIONS.REMOVE_KEY });
  assert.deepEqual(await ask({ action: ACTIONS.KEY_STATUS }), { ok: true, data: { saved: false } });
});

test("key actions from another extension are rejected", async () => {
  const d = deps();
  const reply = await handleMessage({ action: ACTIONS.SAVE_KEY, key: KEY }, { id: "other" }, self, d);
  assert.equal(reply.ok, false);
  assert.equal(await d.keyStore.isSaved(), false);
});

test("capture_linkedin runs the capture and returns its result", async () => {
  const reply = await handleMessage({ action: ACTIONS.CAPTURE_LINKEDIN }, { id: self }, self, deps());
  assert.deepEqual(reply, { ok: true, data: { characters: 5 } });
});

test("a locked vault gives a locked reply instead of an error", async () => {
  const locked = { keyStore: { isSaved: async () => { const e = new Error("Parakh is locked."); e.code = "vault_locked"; throw e; } } };
  const reply = await handleMessage({ action: ACTIONS.KEY_STATUS }, { id: self }, self, locked);
  assert.deepEqual(reply, { ok: false, locked: true, error: "Parakh is locked." });
});
