import { test } from "node:test";
import assert from "node:assert/strict";
import { createQuickCheck } from "../../../src/background/quick-check.js";
import { PROFILE_KEY } from "../../../src/tools/profile.js";

const storage = (saved) => ({ get: async (key) => (key === PROFILE_KEY ? saved : null) });
const page = { ok: true, data: { title: "Backend Engineer", url: "", text: "We need Node.js and SQL." } };
const profile = { resumeText: "Node.js developer", skills: ["Node.js"] };

test("checks the job in front against the saved profile", async () => {
  const check = createQuickCheck({ storage: storage(profile), jobPage: async () => page });
  const result = await check({});
  assert.equal(result.ok, true);
  assert.equal(result.data.title, "Backend Engineer");
});

test("asks for a resume first, and passes on an unreadable page", async () => {
  const unreadable = { ok: false, error: "no page", offerPaste: true };
  const none = createQuickCheck({ storage: storage(null), jobPage: async () => page });
  assert.match((await none({})).error, /resume or LinkedIn/);
  const blocked = createQuickCheck({ storage: storage(profile), jobPage: async () => unreadable });
  assert.deepEqual(await blocked({}), unreadable);
});
