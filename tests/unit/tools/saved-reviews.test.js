import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_REVIEWS, REVIEWS_KEY, findReview, saveReview, stampOf } from "../../../src/tools/saved-reviews.js";
import { createOpenSaved } from "../../../src/background/open-saved.js";
import { createSetSkill } from "../../../src/background/set-skill.js";
import { trackRun } from "../../../src/background/save-job.js";
import { rescore } from "../../../src/tools/rescore.js";
import { showsSkill } from "../../../src/tools/quick-check.js";
import { addSkills, experienceText } from "../../../src/tools/profile.js";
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

  await createSetSkill({ storage })({ skill: "Kubernetes", have: true });
  await open({ url: "https://jobs.test/1" });
  assert.equal(shown.profileChanged, true);
  assert.notEqual(stampOf(null), stampOf(sampleProfile));
});

test("+ adds a skill once, × takes it off, and what is not a name is refused", async () => {
  const storage = memoryStorage({ profile: { skills: ["SQL"] } });
  const set = createSetSkill({ storage });
  await set({ skill: " Kafka ", have: true });
  await set({ skill: "kafka", have: true });
  assert.deepEqual(storage.data.profile.skills, ["SQL", "Kafka"]);
  await set({ skill: "kafka", have: false });
  assert.deepEqual(storage.data.profile.skills, ["SQL"]);
  assert.equal((await set({ skill: "x".repeat(61), have: true })).ok, false);
  assert.equal((await set({ skill: 5, have: true })).ok, false);
});

test("the resume is checked for a skill under every name", () => {
  assert.equal(showsSkill("Ran K8s clusters.", "Kubernetes"), true);
  assert.equal(showsSkill("Wrote JavaScript.", "Java"), false);
});

test("several skills are added at once without repeats", async () => {
  const storage = memoryStorage({ profile: { skills: ["SQL"] } });
  await addSkills(storage, ["sql", "RAG", "rag", " AWS "]);
  assert.deepEqual(storage.data.profile.skills, ["SQL", "RAG", "AWS"]);
  assert.equal(experienceText({ resumeText: "a", linkedinText: "b" }), "a\nb");
  assert.equal(experienceText(null), "");
});

test("+ and × work the rating out again, in the card, the saved review and the tracker", async () => {
  const item = (skill, importance, more = {}) => ({ skill, importance, ...more });
  const match = {
    score: 50,
    matched: [item("SQL", "required", { status: "matched", via: "resume or profile text" })],
    missing: [item("Kafka", "required", { status: "missing", relatedTo: "SQL" })],
    unverified: [],
  };
  const job = run("https://jobs.test/9");
  const record = { ...job, card: { ...job.card, match } };
  const storage = memoryStorage({ profile: sampleProfile });
  await saveReview(storage, record, sampleProfile);
  await trackRun({ storage, clock: { now: () => new Date("2026-12-26") } }, record);
  let current = record;
  const runs = { current: async () => current, restore: async (next) => Boolean((current = next)) };
  const set = createSetSkill({ storage, runs });

  await set({ skill: "kafka", have: true, runId: record.id });
  assert.equal(current.card.match.score, 100);
  assert.deepEqual(current.card.match.missing, []);
  assert.equal(storage.data.reviews[0].card.match.score, 100);
  assert.equal(storage.data.applications[0].score, 100);
  assert.equal(storage.data.applications[0].status, "skipped");
  // Added with no resume to show it, so it is still worth a resume line.
  assert.deepEqual(storage.data.applications[0].missingSkills, [{ skill: "Kafka", importance: "required" }]);

  await set({ skill: "Kafka", have: false, runId: record.id });
  assert.equal(current.card.match.score, 50);
  assert.equal(current.card.match.missing[0].relatedTo, "SQL");
  assert.equal(current.card.match.matched.length, 1); // what the resume says stays
  assert.equal(storage.data.applications[0].score, 50);

  // Another review's button, or a skill the posting does not ask for, changes nothing.
  const before = current;
  await set({ skill: "Rust", have: true, runId: record.id });
  await set({ skill: "Kafka", have: true, runId: "another" });
  assert.equal(current, before);
});

test("the score is weighted the way the server does it, and only the pressed skill moves", () => {
  const match = {
    // Matched from a saved skill the server read under another spelling.
    matched: [{ skill: "node.js", importance: "preferred", via: "profile skills" }],
    missing: [
      { skill: "b", importance: "required" },
      { skill: "c", importance: "required" },
    ],
  };
  const added = rescore(match, "B", true);
  assert.equal(added.score, 60); // 3 of 5 points
  assert.deepEqual(
    added.matched.map((item) => item.skill),
    ["node.js", "b"],
  );
  assert.equal(rescore(match, "rust", true), match);
  assert.equal(rescore(match, "rust", false), match);
});
