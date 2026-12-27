import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DETAILS_KEY,
  mergeDraft,
  readDetails,
  readDraft,
  saveDetails,
  saveDraft,
  sourceOf,
} from "../../../src/tools/details.js";

const memory = () => {
  const map = new Map();
  return {
    get: async (key) => map.get(key),
    set: async (key, value) => map.set(key, value),
    remove: async (key) => map.delete(key),
  };
};

test("saves only known, filled fields", async () => {
  const storage = memory();
  assert.equal(await readDetails(storage), null);
  await saveDetails(storage, { details: { email: " a@b.co ", city: "", password: "x" }, answers: { Other: "no" } });
  assert.deepEqual(await storage.get(DETAILS_KEY), {
    details: { email: "a@b.co" },
    answers: {},
    education: [],
    experience: [],
  });
});

test("a new draft never replaces what the person wrote", () => {
  const merged = mergeDraft(
    { details: { city: "Pune" }, answers: {} },
    { details: { city: "Delhi", email: "a@b.co" } },
  );
  assert.deepEqual(merged.details, { city: "Pune", email: "a@b.co" });
});

test("refining replaces the standard answers, but not one typed while the model worked", () => {
  const sent = { answers: { "Tell us about yourself": "old", "Why should we hire you?": "old" } };
  const current = { answers: { "Tell us about yourself": "old", "Why should we hire you?": "typed since" } };
  const draft = { answers: { "Tell us about yourself": "better", "Why should we hire you?": "better" } };
  assert.deepEqual(mergeDraft(current, draft, sent).answers, {
    "Tell us about yourself": "better",
    "Why should we hire you?": "typed since",
  });
});

test("a college is kept only with its name, and only its own fields", async () => {
  const storage = memory();
  await saveDetails(storage, { education: [{ school: " MIT ", degree: "BTech", grade: "x" }, { degree: "MS" }] });
  assert.deepEqual((await readDetails(storage)).education, [{ school: "MIT", degree: "BTech" }]);
});

test("a new draft adds colleges and fills gaps, and never changes what is there", () => {
  const mine = { education: [{ school: "The University of South Florida", degree: "MS" }] };
  const draft = {
    education: [{ school: "University of South Florida", degree: "Master", field: "CS" }, { school: "MIT" }],
  };
  assert.deepEqual(mergeDraft(mine, draft).education, [
    { school: "The University of South Florida", degree: "MS", field: "CS" },
    { school: "MIT" },
  ]);
});

test("says where a detail was found", () => {
  const profile = { resumeText: "a@b.co", linkedinText: "Pune" };
  assert.equal(sourceOf("A@B.co", profile), "From resume");
  assert.equal(sourceOf("Pune", profile), "From LinkedIn");
  assert.equal(sourceOf("Delhi", profile), "");
  assert.equal(sourceOf("", profile), "");
});

test("a draft is kept apart from what was approved, and approving clears it", async () => {
  const storage = memory();
  await saveDraft(storage, { details: { email: "a@b.co" } });
  assert.equal(await readDetails(storage), null);
  assert.equal((await readDraft(storage)).details.email, "a@b.co");
  await saveDetails(storage, { details: { email: "c@d.co" } });
  assert.equal(await readDraft(storage), null);
});
