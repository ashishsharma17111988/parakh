import test from "node:test";
import assert from "node:assert/strict";
import { APPLICATIONS_KEY, MAX_APPLICATIONS } from "../../../src/tools/applications.js";
import { createSaveApplicationTool } from "../../../src/tools/save-application.js";
import { createRunState } from "../../../src/agent/run-state.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

function make() {
  const storage = memoryStorage();
  const runState = createRunState();
  let n = 0;
  const tool = createSaveApplicationTool({ storage, runState, clock: { now: () => new Date("2026-01-01T00:00:00Z") }, newId: () => `id${++n}` });
  return { storage, runState, tool };
}

test("needs a match first, then saves the code's score not the model's", async () => {
  const { tool, runState, storage } = make();
  assert.match((await tool.run({ title: "Dev", company: "Acme" })).error, /match_skills/);
  runState.setMatch({ score: 72, matched: 3, missing: 1 });
  const r = await tool.run({ title: "Dev", company: "Acme", url: "https://x.com/job/1#top" });
  assert.equal(r.data.saved.score, 72);
  assert.equal(r.data.saved.url, "https://x.com/job/1");
  assert.equal(storage.data[APPLICATIONS_KEY].length, 1);
});

test("saving the same url again replaces and keeps id and status", async () => {
  const { tool, runState, storage } = make();
  runState.setMatch({ score: 50, matched: 1, missing: 1 });
  await tool.run({ title: "Dev", company: "Acme", url: "https://x.com/1" });
  storage.data[APPLICATIONS_KEY][0].status = "applied";
  runState.setMatch({ score: 80, matched: 2, missing: 0 });
  const r = await tool.run({ title: "Dev II", company: "Acme", url: "https://x.com/1" });
  assert.equal(r.data.replaced, true);
  assert.equal(storage.data[APPLICATIONS_KEY].length, 1);
  assert.equal(r.data.saved.status, "applied");
  assert.equal(r.data.saved.id, "id1");
  assert.equal(r.data.saved.score, 80);
});

test("rejects non http urls and caps the list", async () => {
  const { tool, runState, storage } = make();
  runState.setMatch({ score: 1, matched: 0, missing: 1 });
  assert.match((await tool.run({ title: "a", company: "b", url: "javascript:alert(1)" })).error, /http/);
  storage.data[APPLICATIONS_KEY] = Array.from({ length: MAX_APPLICATIONS }, (_, i) => ({ id: `o${i}`, url: null }));
  await tool.run({ title: "a", company: "b" });
  assert.equal(storage.data[APPLICATIONS_KEY].length, MAX_APPLICATIONS);
});
