import { test } from "node:test";
import assert from "node:assert/strict";
import { APPLICATIONS_KEY, listApplications, removeApplication, saveApplication, setStatus } from "../../../src/tools/applications.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const job = (id, score, extra = {}) => ({ id, savedAt: "2026-01-01T00:00:00Z", url: null, title: id, score, ...extra });

test("lists by score, newest first on a tie", async () => {
  const storage = memoryStorage();
  await saveApplication(storage, job("low", 10));
  await saveApplication(storage, job("old", 90));
  await saveApplication(storage, job("new", 90, { savedAt: "2026-02-01T00:00:00Z" }));
  assert.deepEqual((await listApplications(storage)).map((entry) => entry.id), ["new", "old", "low"]);
});

test("saving again keeps status, and fields that were not given", async () => {
  const storage = memoryStorage();
  await saveApplication(storage, job("a", 10, { company: "Acme", notMet: ["location"] }));
  await setStatus(storage, "a", "applied");
  const { saved, replaced } = await saveApplication(storage, job("a", 20, { company: undefined, notMet: undefined }));
  assert.equal(replaced, true);
  assert.equal(saved.score, 20);
  assert.equal(saved.status, "applied");
  assert.equal(saved.company, "Acme");
  assert.deepEqual(saved.notMet, ["location"]);
});

test("an unknown status is ignored and remove drops only that job", async () => {
  const storage = memoryStorage();
  await saveApplication(storage, job("a", 1));
  await saveApplication(storage, job("b", 2));
  await setStatus(storage, "a", "hired!");
  await removeApplication(storage, "b");
  assert.deepEqual(storage.data[APPLICATIONS_KEY].map((entry) => [entry.id, entry.status]), [["a", "saved"]]);
});
