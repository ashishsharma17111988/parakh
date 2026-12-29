import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDealbreakersTool } from "../../../src/engine/tools/dealbreakers.js";
import { calculateExperience } from "../../../src/engine/tools/experience.js";
import { getJobPageTool, MAX_PAGE_CHARS, PAGE_TEXT } from "../../../src/engine/tools/job-page.js";
import { getMyProfileTool } from "../../../src/engine/tools/my-profile.js";
import { objectSchema } from "../../../src/engine/tools/schema.js";
import { canonicalSkill, searchableForms } from "../../../src/engine/tools/skills.js";
import { clip, longerThan } from "../../../src/engine/tools/text.js";

test("text is cut by character, so an emoji is never halved", () => {
  assert.equal(clip("ab\u{1F600}cd", 3), "ab\u{1F600}");
  assert.equal(clip("abc", 3), "abc");
  assert.equal(longerThan("\u{1F600}\u{1F600}", 2), false);
});

test("a long job page and resume are cut, and say so", () => {
  const state = {};
  const page = { title: "Job", url: "u", text: "x".repeat(MAX_PAGE_CHARS + 1) };
  const read = getJobPageTool(page, state).run().data;
  assert.equal(read.truncated, true);
  assert.equal(read[PAGE_TEXT].length, MAX_PAGE_CHARS);
  const mine = getMyProfileTool({ resumeText: "y".repeat(20_001) }).run().data;
  assert.deepEqual([mine.resumeText.length, mine.resumeTruncated], [20_000, true]);
});

test("a tool with no arguments accepts none", () => {
  assert.deepEqual(objectSchema({}), { type: "object", required: [], additionalProperties: false, properties: {} });
});

test("an unlisted skill keeps its own name, and a very short form is not searched for", () => {
  assert.deepEqual(canonicalSkill(" Python "), { key: "python", label: "Python", forms: ["Python"] });
  assert.deepEqual(searchableForms("js"), ["javascript", "ecmascript", "es6"]);
});

test("a month is counted in UTC, both ends included", () => {
  const roles = [{ start: "2025-12", end: "present" }];
  assert.equal(calculateExperience(roles, new Date("2026-01-31T23:00:00Z")).data.months, 2);
});

test("experience is not checked until it has been worked out", () => {
  const state = { pageText: "5 years needed", experienceYears: null };
  const reply = checkDealbreakersTool(null, state).run({ experience: { minYears: 5, evidence: "5 years needed" } });
  assert.match(reply.error, /calculate_experience first/);
});
