import { test } from "node:test";
import assert from "node:assert/strict";
import { createSaveJob } from "../../../src/background/save-job.js";
import { listApplications } from "../../../src/tools/applications.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const run = (card) => ({ id: "r1", card });
const card = {
  job: { title: "Job page", url: "javascript:alert(1)" },
  posting: { title: "Dev", company: "" },
  match: {
    score: 40,
    matched: [{ skill: "node" }],
    missing: [{ skill: "rust", importance: "required", evidence: "x" }, { skill: "go" }],
  },
  requirements: [
    { check: "experience", status: "pass" },
    { check: "noticePeriod", status: "fail" },
  ],
};
const save = (current, storage = memoryStorage(), choice = "saved") =>
  createSaveJob({ currentRun: async () => current, storage, clock: { now: () => new Date("2026-01-01T00:00:00Z") } })(
    choice,
  );

test("saves what the worker recorded, keeping only web addresses", async () => {
  const { data } = await save(run(card));
  assert.deepEqual(
    [
      data.saved.id,
      data.saved.title,
      data.saved.score,
      data.saved.matched,
      data.saved.missing,
      data.saved.url,
      data.saved.notMet,
    ],
    ["r1", "Dev", 40, 1, 2, null, ["noticePeriod"]],
  );
});

test("keeps the skill names for the resume page", async () => {
  const { saved } = (await save(run(card))).data;
  assert.deepEqual(saved.matchedSkills, ["node"]);
  assert.deepEqual(saved.missingSkills[0], { skill: "rust", importance: "required" });
});

test("a skill only in the skills list stays in the resume suggestions", async () => {
  const matched = [
    { skill: "node", via: "resume or profile text" },
    { skill: "aws", via: "profile skills" },
  ];
  const { saved } = (await save(run({ ...card, match: { score: 70, matched, missing: [{ skill: "go" }] } }))).data;
  assert.deepEqual(
    saved.missingSkills.map((item) => item.skill),
    ["go", "aws"],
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

test("skip moves a saved job to skipped", async () => {
  const storage = memoryStorage();
  await save(run(card), storage);
  const { data } = await save(run(card), storage, "skipped");
  assert.equal(data.saved.status, "skipped");
  assert.equal(storage.data.applications[0].status, "skipped");
});

test("apply marks the job applying, and an applied job stays applied", async () => {
  const storage = memoryStorage();
  assert.equal((await save(run(card), storage, "applying")).data.saved.status, "applying");
  storage.data.applications[0].status = "applied";
  assert.equal((await save(run(card), storage, "skipped")).data.saved.status, "applied");
});

test("a job picked from the quick check is saved with no score", async () => {
  const session = memoryStorage();
  await session.set("quickChecks", [{ id: "q1", title: "Dev at Acme", url: "https://jobs.example/1" }]);
  const saveJob = createSaveJob({
    currentRun: async () => assert.fail("the last review is another job"),
    session,
    storage: memoryStorage(),
    clock: { now: () => new Date("2026-01-01T00:00:00Z") },
  });
  const { data } = await saveJob("saved", "q1");
  assert.deepEqual([data.saved.title, data.saved.status, data.saved.score], ["Dev at Acme", "saved", undefined]);
  assert.equal((await saveJob("saved", "gone")).ok, false);
});

test("pressing Skip is remembered as your own, and undoing another mark is not", async () => {
  const storage = memoryStorage();
  const saveJob = createSaveJob({
    currentRun: async () => run(card),
    storage,
    clock: { now: () => new Date("2026-01-01T00:00:00Z") },
  });
  await saveJob("skipped");
  assert.equal((await listApplications(storage))[0].skippedAt, "2026-01-01T00:00:00.000Z");
  await saveJob("skipped", undefined, { undo: true });
  assert.equal((await listApplications(storage))[0].skippedAt, undefined);
});
