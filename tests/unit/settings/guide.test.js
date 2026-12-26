import { test } from "node:test";
import assert from "node:assert/strict";
import { guideSteps } from "../../../src/settings/guide.js";
import { normalizeProfile } from "../../../src/tools/profile.js";

const nothing = { profile: null, choice: null, details: null, reviewed: false };
const guide = (saved) => guideSteps({ ...nothing, ...saved });

test("a new person starts at the model with nothing done", () => {
  const { steps, done, next } = guide({});
  assert.deepEqual([steps.length, done, next], [5, 0, 0]);
});

test("a resume or LinkedIn text does step two, and the note asks for the other", () => {
  const step = (raw) => guide({ profile: normalizeProfile(raw) }).steps[1];
  assert.equal(step({ skills: ["SQL"] }).done, false);
  assert.match(step({ resumeText: "cv" }).doneNote, /Adding LinkedIn too/);
  assert.match(step({ linkedinText: "me" }).doneNote, /Adding your resume too/);
  assert.equal(step({ resumeText: "cv", linkedinText: "me" }).doneNote, "Resume and LinkedIn added.");
});

test("any preference counts, and everything saved leaves no next step", () => {
  for (const preferences of [{ locations: ["Pune"] }, { workModes: ["remote"] }, { noticePeriodDays: 0 }])
    assert.equal(guide({ profile: normalizeProfile({ resumeText: "cv", preferences }) }).steps[3].done, true);
  const all = guide({
    profile: normalizeProfile({ resumeText: "cv", preferences: { workModes: ["remote"] } }),
    choice: { provider: "openai" },
    details: {},
    reviewed: true,
  });
  assert.deepEqual([all.done, all.next, all.steps[0].doneNote], [5, -1, "OpenAI"]);
});

test("skills alone do not tick preferences, since a saved resume fills them in", () => {
  const { steps, next } = guide({ profile: normalizeProfile({ resumeText: "cv", skills: ["SQL"] }) });
  assert.equal(steps[3].done, false);
  assert.equal(next, 0);
});

test("after one of resume or LinkedIn, the other and the details are offered", () => {
  const labels = (step) => step.actions.map(([label]) => label);
  const { steps } = guide({ profile: normalizeProfile({ resumeText: "cv" }) });
  assert.deepEqual([steps[1].offered, labels(steps[1])], [true, ["View resume", "Add LinkedIn"]]);
  assert.deepEqual([steps[2].offered, labels(steps[2])], [true, ["Check details"]]);
  assert.deepEqual(labels(guide({ profile: normalizeProfile({ linkedinText: "me" }) }).steps[1]), [
    "View LinkedIn",
    "Upload resume",
  ]);
  assert.equal(guide({}).steps[2].offered, false);
});

test("while details are gathered the step says from where, and finished steps link to their pages", () => {
  const profile = normalizeProfile({ resumeText: "cv", linkedinText: "me", skills: ["SQL"] });
  const { steps } = guide({ profile, gathering: true });
  assert.equal(steps[2].note, "Gathering your details from your resume and LinkedIn profile");
  assert.deepEqual([steps[2].busy, steps[2].offered, steps[2].actions], [true, false, []]);
  assert.deepEqual(steps[3].links, [["View or change", "#preferences"]]);
  const done = guide({ profile, choice: { provider: "openai" }, details: {} }).steps;
  assert.deepEqual(done[0].links, [["Change", "#model"]]);
  assert.deepEqual(done[2].links, [["View or edit details", "#details"]]);
});
