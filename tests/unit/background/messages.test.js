import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIONS, handleMessage } from "../../../src/background/messages.js";

const self = "abc123";
const fakeRuns = () => ({
  start: async (input) => ({ ok: true, data: input }),
  cancel: async () => ({ ok: true }),
  current: async () => ({ id: "r1" }),
});
const deps = () => ({
  quickCheck: async (input) => ({ ok: true, data: input }),
  captureLinkedIn: async () => ({ ok: true, data: { characters: 5 } }),
  runs: fakeRuns(),
  saveJob: async (choice) => ({ ok: true, data: choice }),
  suggestLine: async (input) => ({ ok: true, data: input }),
});

test("run actions reach the run controller, and only the pasted text is passed on", async () => {
  const ask = (m) => handleMessage(m, { id: self }, self, deps());
  assert.deepEqual(await ask({ action: ACTIONS.START_RUN, pastedText: "job", extra: 1 }), {
    ok: true,
    data: { pastedText: "job", cutOk: undefined },
  });
  assert.deepEqual(await ask({ action: ACTIONS.CANCEL_RUN }), { ok: true });
  assert.deepEqual(await ask({ action: ACTIONS.QUICK_CHECK, pastedText: "job", extra: 1 }), {
    ok: true,
    data: { pastedText: "job" },
  });
  assert.deepEqual(await ask({ action: ACTIONS.GET_RUN }), { ok: true, data: { run: { id: "r1" } } });
  assert.deepEqual(await ask({ action: ACTIONS.SAVE_JOB, score: 100 }), { ok: true, data: "saved" });
  assert.deepEqual(await ask({ action: ACTIONS.SKIP_JOB }), { ok: true, data: "skipped" });
  assert.deepEqual(await ask({ action: ACTIONS.APPLY_JOB }), { ok: true, data: "applying" });
  assert.deepEqual(await ask({ action: ACTIONS.SUGGEST_LINE, jobId: "j", skill: "rust", done: "d", extra: 1 }), {
    ok: true,
    data: { jobId: "j", skill: "rust", done: "d" },
  });
});

test("a message from another extension is rejected", async () => {
  const reply = await handleMessage({ action: ACTIONS.GET_RUN }, { id: "other" }, self, deps());
  assert.equal(reply.ok, false);
  assert.match(reply.error, /did not come from this extension/);
});

test("a message with no sender is rejected", async () => {
  const reply = await handleMessage({ action: ACTIONS.GET_RUN }, undefined, self, deps());
  assert.equal(reply.ok, false);
});

test("an unknown action is rejected and the error lists the allowed ones", async () => {
  const reply = await handleMessage({ action: "deleteEverything" }, { id: self }, self, deps());
  assert.equal(reply.ok, false);
  assert.match(reply.error, /Unknown action "deleteEverything"/);
  assert.match(reply.error, /Allowed actions: capture_linkedin, start_run, cancel_run, get_run, save_job/);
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

test("capture_linkedin runs the capture and returns its result", async () => {
  const reply = await handleMessage({ action: ACTIONS.CAPTURE_LINKEDIN }, { id: self }, self, deps());
  assert.deepEqual(reply, { ok: true, data: { characters: 5 } });
});

test("a locked vault gives a locked reply instead of an error", async () => {
  const locked = {
    saveJob: async () => {
      const e = new Error("Parakh is locked.");
      e.code = "vault_locked";
      throw e;
    },
  };
  const reply = await handleMessage({ action: ACTIONS.SAVE_JOB }, { id: self }, self, locked);
  assert.deepEqual(reply, { ok: false, locked: true, error: "Parakh is locked." });
});

test("moving to a tab is for the panel on a page, and takes that page's tab", async () => {
  const open = (sender) =>
    handleMessage({ action: ACTIONS.OPEN_TAB }, sender, self, { ...deps(), openTab: async (id) => ({ ok: true, id }) });
  assert.deepEqual(await open({ id: self, tab: { id: 7 } }), { ok: true, id: 7 });
  assert.equal((await open({ id: self })).ok, false);
});

test("the panel on a page is told the cities that match what was typed", async () => {
  const ask = (text) => handleMessage({ action: ACTIONS.FORM, step: "cities", text }, { id: self }, self, deps());
  assert.deepEqual((await ask("Guru")).cities, [{ name: "Gurugram", detail: "Haryana, India" }]);
  for (const bad of [undefined, 5, "x".repeat(101)]) assert.equal((await ask(bad)).ok, false);
});

test("only the box on a page can ask for a review", async () => {
  const asked = [];
  const review = async (id) => (asked.push(id), { ok: true });
  const ask = (sender) => handleMessage({ action: ACTIONS.FORM, step: "review" }, sender, self, { ...deps(), review });
  assert.equal((await ask({ id: self, tab: { id: 7 } })).ok, true);
  assert.equal((await ask({ id: self })).ok, false);
  assert.deepEqual(asked, [7]);
});
