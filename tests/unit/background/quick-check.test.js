import { test } from "node:test";
import assert from "node:assert/strict";
import { createQuickCheck } from "../../../src/background/quick-check.js";
import { memoryStorage } from "../../helpers/memory-storage.js";
import { PROFILE_KEY } from "../../../src/tools/profile.js";

const storage = (saved) => ({ get: async (key) => (key === PROFILE_KEY ? saved : null) });
const page = { ok: true, data: { title: "Backend Engineer", url: "", text: "We need Node.js and SQL." } };
const profile = { resumeText: "Node.js developer", skills: ["Node.js"] };

test("checks the job in front against the saved profile", async () => {
  const check = createQuickCheck({
    session: memoryStorage(),
    newId: () => "q1",
    storage: storage(profile),
    jobPage: async () => page,
  });
  const result = await check({});
  assert.equal(result.ok, true);
  assert.equal(result.data.title, "Backend Engineer");
  assert.equal(result.data.id, "q1");
});

test("asks for a resume first, and passes on an unreadable page", async () => {
  const unreadable = { ok: false, error: "no page", offerPaste: true };
  const none = createQuickCheck({
    session: memoryStorage(),
    newId: () => "q1",
    storage: storage(null),
    jobPage: async () => page,
  });
  assert.match((await none({})).error, /resume or LinkedIn/);
  const blocked = createQuickCheck({
    session: memoryStorage(),
    newId: () => "q1",
    storage: storage(profile),
    jobPage: async () => unreadable,
  });
  assert.deepEqual(await blocked({}), unreadable);
});
