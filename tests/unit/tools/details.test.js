import { test } from "node:test";
import assert from "node:assert/strict";
import { DETAILS_KEY, mergeDraft, readDetails, saveDetails, sourceOf } from "../../../src/tools/details.js";

const memory = () => {
  const map = new Map();
  return { get: async (key) => map.get(key), set: async (key, value) => map.set(key, value) };
};

test("saves only known, filled fields", async () => {
  const storage = memory();
  assert.equal(await readDetails(storage), null);
  await saveDetails(storage, { details: { email: " a@b.co ", city: "", password: "x" }, answers: { Other: "no" } });
  assert.deepEqual(await storage.get(DETAILS_KEY), { details: { email: "a@b.co" }, answers: {} });
});

test("a new draft never replaces what the person wrote", () => {
  const merged = mergeDraft(
    { details: { city: "Pune" }, answers: {} },
    { details: { city: "Delhi", email: "a@b.co" } },
  );
  assert.deepEqual(merged.details, { city: "Pune", email: "a@b.co" });
});

test("says where a detail was found", () => {
  const profile = { resumeText: "a@b.co", linkedinText: "Pune" };
  assert.equal(sourceOf("A@B.co", profile), "From resume");
  assert.equal(sourceOf("Pune", profile), "From LinkedIn");
  assert.equal(sourceOf("Delhi", profile), "");
  assert.equal(sourceOf("", profile), "");
});
