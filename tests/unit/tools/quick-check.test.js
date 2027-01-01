import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SKILL_GROUPS, quickCheck } from "../../../src/tools/quick-check.js";

const profile = {
  resumeText: "Backend engineer with 6 years of experience in Node.js.",
  linkedinText: "",
  skills: ["Node.js"],
  preferences: { workModes: ["remote"] },
};
const check = (text, own = profile) => quickCheck({ title: "Job", text }, own);

test("splits the skills a posting names into seen and not seen", () => {
  const result = check(
    "We need NodeJS, TypeScript and K8s. Hybrid role, 5+ years of experience. Notice period under 30 days.",
  );
  assert.deepEqual(result.found, ["node.js"]);
  assert.deepEqual(result.missing, ["typescript", "kubernetes"]);
  assert.equal(result.verdict, "Some of your skills are here");
  assert.deepEqual(
    result.requirements.map((item) => [item.text, item.tone]),
    [
      ["5+ years: you say 6", "good"],
      ["Mentions hybrid work", "fair"],
      ["Notice period: check", "fair"],
    ],
  );
});

test("ordinary words and letters inside words are not skills", () => {
  const result = check("Express yourself and join the rest of the team. Bring your json files.");
  assert.deepEqual([...result.found, ...result.missing], []);
  assert.equal(result.verdict, "Not enough to judge");
});

test("ordinary words do not count as skills, in the posting or the resume", () => {
  assert.deepEqual(check("An opportunity to excel. Swift action, and react quickly.").missing, []);
  assert.deepEqual(check("We need React.", { ...profile, resumeText: "I react quickly." }).missing, ["react"]);
  assert.deepEqual(check("We need React.", { ...profile, resumeText: "Built with React." }).found, ["react"]);
});

test("the age of the company is not the experience asked for", () => {
  const result = check("We have been around for 25 years. You have 5+ years of experience.");
  assert.equal(result.requirements[0].text, "5+ years: you say 6");
});

test("a skill the user lists that nobody else knows is still found", () => {
  assert.deepEqual(check("Experience with COBOL is needed.", { ...profile, skills: ["COBOL"] }).found, ["cobol"]);
});

test("years are only compared when the resume states them", () => {
  const result = check("3-5 years of experience", { ...profile, resumeText: "Engineer." });
  assert.equal(result.requirements[0].text, "Asks for 3+ years");
});

test("knows every skill name the server knows", () => {
  const python = readFileSync(new URL("../../../server/parakh/tools/skills.py", import.meta.url), "utf8");
  const block = python.slice(python.indexOf("GROUPS = ["), python.indexOf("\n]"));
  const server = [...block.matchAll(/^ {4}\[(.+)\],$/gm)].map((match) => JSON.parse(`[${match[1]}]`));
  assert.ok(server.length > 20);
  for (const group of server)
    assert.deepEqual(
      SKILL_GROUPS.find((own) => own[0] === group[0]),
      group,
    );
});
