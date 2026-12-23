import { test } from "node:test";
import assert from "node:assert/strict";
import { createSaveJob } from "../../../src/background/save-job.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const run = (card) => ({ id: "r1", card });
const card = {
  job: { title: "Job page", url: "javascript:alert(1)" },
  posting: { title: "Dev", company: "" },
  match: { score: 40, matched: [{}], missing: [{}, {}] },
  requirements: [{ check: "experience", status: "pass" }, { check: "noticePeriod", status: "fail" }],
};
const save = (current, storage = memoryStorage()) =>
  createSaveJob({ currentRun: async () => current, storage, clock: { now: () => new Date("2026-01-01T00:00:00Z") } })();

test("saves what the worker recorded, keeping only web addresses", async () => {
  const { data } = await save(run(card));
  assert.deepEqual(
    [data.saved.id, data.saved.title, data.saved.score, data.saved.matched, data.saved.missing, data.saved.url, data.saved.notMet],
    ["r1", "Dev", 40, 1, 2, null, ["noticePeriod"]],
  );
});

test("falls back to the page title", async () => {
  assert.equal((await save(run({ ...card, posting: undefined }))).data.saved.title, "Job page");
});

test("saving twice keeps one entry", async () => {
  const storage = memoryStorage();
  await save(run(card), storage);
  await save(run(card), storage);
  assert.equal(storage.data.applications.length, 1);
});

test("refuses when there is no rating", async () => {
  for (const current of [null, run({})]) assert.equal((await save(current)).ok, false);
});
