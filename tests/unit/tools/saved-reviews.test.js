import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_REVIEWS, REVIEWS_KEY, findReview, saveReview, stampOf } from "../../../src/tools/saved-reviews.js";
import { createOpenSaved } from "../../../src/background/open-saved.js";
import { createAddSkill } from "../../../src/background/add-skill.js";
import { memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

const run = (url, id = "a") => ({
  id,
  status: "done",
  startedAt: "2026-12-24T10:00:00.000Z",
  card: { job: { url }, match: { score: 40 } },
});

test("the last rating of each page is kept, newest first, up to a limit", async () => {
  const storage = memoryStorage();
  await saveReview(storage, run("https://jobs.test/1#top"), sampleProfile);
  await saveReview(storage, run("https://jobs.test/1", "b"), sampleProfile);
  assert.equal(storage.data[REVIEWS_KEY].length, 1);
  assert.equal((await findReview(storage, "https://jobs.test/1")).id, "b");
  for (let n = 2; n <= MAX_REVIEWS + 1; n++) await saveReview(storage, run(`https://jobs.test/${n}`), sampleProfile);
  assert.equal(storage.data[REVIEWS_KEY].length, MAX_REVIEWS);
  assert.equal(await findReview(storage, "https://jobs.test/1"), null);
});

test("a review without a score or a web address is not kept", async () => {
  const storage = memoryStorage();
  await saveReview(storage, run(""), sampleProfile);
  await saveReview(storage, { ...run("https://jobs.test/1"), status: "error" }, sampleProfile);
  assert.equal(await findReview(storage, "https://jobs.test/1"), null);
  assert.equal(await findReview(storage, "not a url"), null);
});

test("opening a saved page shows it again and says whether the profile changed", async () => {
  const storage = memoryStorage({ profile: sampleProfile });
  let shown;
  const open = createOpenSaved({ storage, runs: { restore: async (value) => Boolean((shown = value)) } });
  assert.deepEqual((await open({ url: "https://jobs.test/1" })).data, { found: false });

  const { normalizeProfile } = await import("../../../src/tools/profile.js");
  await saveReview(storage, run("https://jobs.test/1"), normalizeProfile(sampleProfile));
  assert.equal((await open({ url: "https://jobs.test/1" })).data.found, true);
  assert.equal(shown.profileChanged, false);

  await createAddSkill({ storage })({ skill: "Kubernetes" });
  await open({ url: "https://jobs.test/1" });
  assert.equal(shown.profileChanged, true);
  assert.notEqual(stampOf(null), stampOf(sampleProfile));
});

test("+ adds a skill once and refuses what is not a name", async () => {
  const storage = memoryStorage({ profile: { skills: ["SQL"] } });
  const add = createAddSkill({ storage });
  await add({ skill: " Kafka " });
  await add({ skill: "kafka" });
  assert.deepEqual(storage.data.profile.skills, ["SQL", "Kafka"]);
  assert.equal((await add({ skill: "x".repeat(61) })).ok, false);
  assert.equal((await add({ skill: 5 })).ok, false);
});
