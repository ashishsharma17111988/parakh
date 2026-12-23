import test from "node:test";
import assert from "node:assert/strict";
import { createMatchSkillsTool } from "../../../src/tools/match-skills.js";
import { createRunState } from "../../../src/agent/run-state.js";
import { jobText, memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

function make({ profile = sampleProfile, page = jobText } = {}) {
  const runState = createRunState();
  if (page) runState.setPageText(page);
  const tool = createMatchSkillsTool({ storage: memoryStorage(profile ? { profile } : {}), runState });
  return { tool, runState };
}

test("scores verified skills by weight and records the match", async () => {
  const { tool, runState } = make();
  const r = await tool.run({ skills: [
    { skill: "Node.js", evidence: "Strong Node.js and TypeScript required" },
    { skill: "TypeScript", evidence: "Strong Node.js and TypeScript required" },
    { skill: "Kubernetes", evidence: "Experience with Kubernetes is a plus", importance: "preferred" },
  ] });
  assert.equal(r.ok, true);
  assert.equal(r.data.score, 40);
  assert.deepEqual(r.data.matched.map((m) => m.skill), ["node.js"]);
  assert.deepEqual(r.data.missing.map((m) => m.skill).sort(), ["kubernetes", "typescript"]);
  assert.deepEqual(runState.getMatch(), { score: 40, matched: 1, missing: 2 });
});

test("a skill found only in resume text counts, via resume text", async () => {
  const { tool } = make({ page: "Must know PostgreSQL well and databases." });
  const r = await tool.run({ skills: [{ skill: "Postgres", evidence: "Must know PostgreSQL well" }] });
  assert.equal(r.data.matched[0].via, "resume or profile text");
});

test("a quote that is not in the page is unverified and not scored", async () => {
  const { tool } = make();
  const r = await tool.run({ skills: [
    { skill: "Node.js", evidence: "Strong Node.js and TypeScript required" },
    { skill: "Rust", evidence: "Deep Rust expertise needed" },
  ] });
  assert.equal(r.data.score, 100);
  assert.equal(r.data.unverified[0].skill, "Rust");
});

test("a quote that does not mention the skill is unverified", async () => {
  const { tool } = make();
  const r = await tool.run({ skills: [
    { skill: "Node.js", evidence: "Strong Node.js and TypeScript required" },
    { skill: "Python", evidence: "Hybrid role. Notice period" },
  ] });
  assert.match(r.data.unverified[0].reason, /does not mention/);
});

test("duplicates collapse and required wins", async () => {
  const { tool } = make();
  const r = await tool.run({ skills: [
    { skill: "Node", evidence: "Strong Node.js and TypeScript required", importance: "preferred" },
    { skill: "node.js", evidence: "Strong Node.js and TypeScript required", importance: "required" },
  ] });
  assert.equal(r.data.matched.length, 1);
  assert.equal(r.data.matched[0].importance, "required");
});

test("errors are helpful", async () => {
  assert.match((await make({ page: null }).tool.run({ skills: [{ skill: "a", evidence: "abcdefghij" }] })).error, /get_job_page/);
  assert.match((await make({ profile: null }).tool.run({ skills: [{ skill: "a", evidence: "abcdefghij" }] })).error, /settings/);
  const none = await make().tool.run({ skills: [{ skill: "Rust", evidence: "nothing like this here" }] });
  assert.equal(none.ok, false);
  assert.match(none.error, /exact words/);
});

test("skills found only in the LinkedIn text count too", async () => {
  const profile = { ...sampleProfile, resumeText: "Backend engineer.", linkedinText: "Skills: Kubernetes, Terraform" };
  const { tool } = make({ profile, page: "Experience with Kubernetes is needed for this role." });
  const r = await tool.run({ skills: [{ skill: "Kubernetes", evidence: "Experience with Kubernetes is needed" }] });
  assert.equal(r.data.matched[0].via, "resume or profile text");
});

test("job title and company are kept only when the job text has them", async () => {
  const runState = createRunState();
  runState.setPageText(jobText);
  const tool = createMatchSkillsTool({ storage: memoryStorage({ profile: sampleProfile }), runState });
  const skills = [{ skill: "Node.js", evidence: "Strong Node.js and TypeScript required" }];
  const { data } = await tool.run({ skills, jobTitle: "Senior Backend Engineer", company: "Initech" });
  assert.deepEqual(data.posting, { title: "Senior Backend Engineer", company: "" });
});
