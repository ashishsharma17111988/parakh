import { test } from "node:test";
import assert from "node:assert/strict";
import { runAgent } from "../../../src/agent/loop.js";
import { createRegistry } from "../../../src/agent/registry.js";
import { createRunState } from "../../../src/agent/run-state.js";
import { createRunController } from "../../../src/background/run-controller.js";
import { createTools } from "../../../src/tools/index.js";
import { scriptedLlm } from "../../helpers/fake-llm.js";
import { jobText, memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";
import { LYING_ANSWER, REVIEW_SCORE, reviewScript } from "../../helpers/review-script.js";

const page = { ok: true, data: { title: "Job", url: "https://x.example/1", text: jobText } };
const clock = { now: () => new Date("2026-06-01T00:00:00Z") };

function setup(overrides = {}) {
  const store = memoryStorage(overrides.saved ? { run: overrides.saved } : {});
  const seen = { keepAlive: 0, pages: [], finished: [] };
  const deps = {
    store,
    checkReady: async () => ({ ok: true }),
    readPage: async () => page,
    runReview: async ({ page: given }) => {
      seen.pages.push(given);
      return { status: "done", answer: "ok", messages: [] };
    },
    clock,
    newId: () => "r1",
    keepAlive: () => {
      seen.keepAlive++;
      return () => seen.keepAlive--;
    },
    onFinished: async (run) => void seen.finished.push(run.status),
    ...overrides,
  };
  return { runs: createRunController(deps), store, seen };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
// A review that waits until the test ends it or it is cancelled.
function heldReview() {
  const held = {};
  held.runReview = ({ onStep, signal }) => {
    Object.assign(held, { onStep, signal });
    return new Promise((resolve, reject) => Object.assign(held, { resolve, reject }));
  };
  return held;
}

test("a full review through the real loop and tools shows the score from code", async () => {
  const llm = scriptedLlm(reviewScript());
  const runReview = ({ page: given, onStep, signal }) => {
    const tools = createTools({ storage: memoryStorage({ profile: sampleProfile }), clock, newId: () => "id", runState: createRunState(), readPage: async () => given });
    return runAgent({ llm, registry: createRegistry(tools), system: "S", userRequest: "U", onStep, signal });
  };
  const { runs, seen } = setup({ runReview });
  assert.deepEqual(await runs.start({}), { ok: true });
  await settle();
  const run = await runs.current();
  assert.equal(run.status, "done");
  assert.equal(run.steps.at(-1).text, LYING_ANSWER, "the claim is kept for the trace");
  assert.doesNotMatch(JSON.stringify(run.card), /100/);
  assert.equal(run.card.match.score, REVIEW_SCORE);
  assert.equal(run.card.match.unverified[0].skill, "Rust");
  assert.deepEqual(run.card.requirements.map((item) => item.status), ["pass", "fail"]);
  assert.equal(run.steps.filter((step) => step.kind === "model").length, 6);
  assert.equal(seen.keepAlive, 0, "the worker is let go once the review ends");
  assert.deepEqual(seen.finished, ["done"]);
});

test("only one review runs at a time, even on a double click", async () => {
  const { runs } = setup(heldReview());
  const [first, second] = await Promise.all([runs.start({}), runs.start({})]);
  assert.equal(first.ok, true);
  assert.match(second.error, /already running/);
});

test("a failed check or an unreadable page starts nothing, and the next start works", async () => {
  let ready = { ok: false, error: "No key" };
  const { runs, store, seen } = setup({ checkReady: async () => ready });
  assert.deepEqual(await runs.start({}), ready, "a missing key does not offer the paste box");
  assert.equal(store.data.run, undefined);
  ready = { ok: true };
  assert.deepEqual(await runs.start({}), { ok: true });
  await settle();
  assert.equal(seen.pages.length, 1);

  const unreadable = { ok: false, error: "Cannot read" };
  assert.deepEqual(await setup({ readPage: async () => unreadable }).runs.start({}), { ...unreadable, offerPaste: true });
  const empty = { ok: true, data: { title: "Job", url: "", text: "Loading" } };
  assert.equal((await setup({ readPage: async () => empty }).runs.start({})).offerPaste, true);
});

test("a locked vault is passed on and does not block the next start", async () => {
  let locked = true;
  const { runs } = setup({
    checkReady: async () => {
      if (locked) throw Object.assign(new Error("locked"), { code: "vault_locked" });
      return { ok: true };
    },
  });
  await assert.rejects(runs.start({}), { code: "vault_locked" });
  locked = false;
  assert.equal((await runs.start({})).ok, true);
});

test("pasted text is used instead of the page, and bad pastes are refused", async () => {
  const { runs, seen } = setup({ readPage: async () => assert.fail("the page must not be read") });
  assert.match((await runs.start({ pastedText: "short" })).error, /at least 80/);
  assert.match((await runs.start({ pastedText: 42 })).error, /at least 80/);
  assert.match((await runs.start({ pastedText: "x".repeat(50_001) })).error, /too long/);
  assert.equal((await runs.start({ pastedText: jobText })).ok, true);
  await settle();
  assert.equal(seen.pages[0].data.text, jobText);
});

test("cancel stops at once, aborts the work and ignores late events", async () => {
  const held = heldReview();
  const { runs, store, seen } = setup(held);
  await runs.start({});
  assert.deepEqual(await runs.cancel(), { ok: true });
  assert.equal(held.signal.aborted, true);
  held.onStep({ type: "model", step: 1, sent: 2, message: { content: "late" } });
  held.resolve({ status: "done", answer: "late" });
  await settle();
  assert.equal(store.data.run.status, "cancelled");
  assert.deepEqual(store.data.run.steps, []);
  assert.equal(seen.keepAlive, 0);
  assert.deepEqual(seen.finished, [], "a cancelled review is not listed");
  assert.equal((await runs.cancel()).ok, false);
});

test("a cancelled review cannot write over the next one", async () => {
  const held = heldReview();
  const { runs, store } = setup(held);
  await runs.start({});
  const resolveFirst = held.resolve;
  await runs.cancel();
  await runs.start({});
  resolveFirst({ status: "done", answer: "old" });
  await settle();
  assert.equal(store.data.run.status, "running");
});

test("a crash in the review ends it with a plain message", async () => {
  const { runs } = setup({ runReview: async () => { throw new Error("internal detail"); } });
  await runs.start({});
  await settle();
  const run = await runs.current();
  assert.equal(run.status, "error");
  assert.doesNotMatch(run.error, /internal detail/);
});

test("a record left running by a stopped worker is reported as interrupted", async () => {
  const saved = { id: "old", status: "running", steps: [], card: {}, error: null };
  const { runs, store } = setup({ saved });
  const run = await runs.current();
  assert.equal(run.status, "error");
  assert.match(run.error, /Chrome stopped the review/);
  assert.equal(store.data.run.status, "error");
});
