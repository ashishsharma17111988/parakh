import test from "node:test";
import assert from "node:assert/strict";
import { containsTerm, textNorm, verifyEvidence } from "../../../src/tools/text.js";
import { canonicalSkill, searchableForms } from "../../../src/tools/skills.js";
import { samePlace } from "../../../src/tools/places.js";
import { normalizeProfile } from "../../../src/tools/profile.js";

test("textNorm keeps c++ and c#", () => {
  assert.equal(textNorm("C++, C# and Node.js!"), "c++ c# and node js");
});

test("containsTerm matches whole words only", () => {
  assert.equal(containsTerm(textNorm("we use javascript"), "java"), false);
  assert.equal(containsTerm(textNorm("we use Node.js daily"), textNorm("node.js")), true);
});

test("verifyEvidence checks the quote against the page", () => {
  const page = "We need strong Node.js and TypeScript skills.";
  assert.equal(verifyEvidence(page, "strong Node.js and TypeScript").ok, true);
  assert.equal(verifyEvidence(page, "five years of Rust").ok, false);
  assert.match(verifyEvidence(page, "Node").reason, /too short/);
});

test("skill aliases share a key", () => {
  assert.equal(canonicalSkill("JS").key, canonicalSkill("JavaScript").key);
  assert.equal(canonicalSkill("Node").key, canonicalSkill("node.js").key);
  assert.notEqual(canonicalSkill("Java").key, canonicalSkill("JavaScript").key);
});

test("short aliases are not searched in resume text", () => {
  assert.ok(!searchableForms("JavaScript").includes("js"));
  assert.ok(searchableForms("C++").includes("c++"));
});

test("samePlace handles city aliases and containment", () => {
  assert.equal(samePlace("Bengaluru", "Bangalore"), true);
  assert.equal(samePlace("Pune, India", "Pune"), true);
  assert.equal(samePlace("Mumbai", "Pune"), false);
  assert.equal(samePlace("", "Pune"), false);
});

test("normalizeProfile cleans input and rejects empty profiles", () => {
  assert.equal(normalizeProfile(undefined), null);
  assert.equal(normalizeProfile({ resumeText: "  ", skills: [] }), null);
  const p = normalizeProfile({ skills: [" a ", "a", 3, ""], preferences: { workModes: ["Remote"], noticePeriodDays: -1 } });
  assert.deepEqual(p.skills, ["a"]);
  assert.deepEqual(p.preferences.workModes, ["remote"]);
  assert.equal(p.preferences.noticePeriodDays, null);
});
