import { test } from "node:test";
import assert from "node:assert/strict";
import { namesUsed } from "../../../src/tools/quick-check.js";
import { aliasNote, mergeSkills, separateSkill, skillKey } from "../../../src/tools/skill-merge.js";
import { addSkills, keepSeparate, readMerges, removeSkill, tidySkills } from "../../../src/tools/profile.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const skillsIn = async (storage) => (await storage.get("profile")).skills;

test("one skill under several names is kept once, the others listed with it", () => {
  const merged = mergeSkills({ skills: ["SDLC", "C#", "Software Development Lifecycle", "c sharp", "sdlc", ".NET"] });
  assert.deepEqual(merged.skills, ["SDLC", "C#", ".NET"]);
  assert.deepEqual(merged.also, { SDLC: ["Software Development Lifecycle"], "C#": ["c sharp"] });
  assert.equal(merged.merged, 2);
});

test("ASP.NET is not .NET, and names in another script stay apart", () => {
  assert.notEqual(skillKey("ASP.NET"), skillKey(".NET"));
  assert.equal(skillKey(".NET Core"), skillKey("dotnet"));
  assert.equal(mergeSkills({ skills: ["\u0921\u0947\u091f\u093e", "\u0915\u094b\u0921"] }).skills.length, 2);
});

test("keeping separate gives each name its place back, for good", () => {
  const split = separateSkill(mergeSkills({ skills: ["SDLC", "software development life cycle"] }), "SDLC");
  assert.deepEqual(split.skills, ["SDLC", "software development life cycle"]);
  assert.deepEqual(mergeSkills(split).skills, split.skills);
  assert.deepEqual(split.also, {});
});

test("saved skills merge as they are added, tidied, split and removed", async () => {
  const storage = memoryStorage({ profile: { skills: ["Kubernetes", "K8s"] } });
  assert.equal(await tidySkills(storage), 1);
  assert.equal(await tidySkills(storage), 0);
  assert.deepEqual(await skillsIn(storage), ["Kubernetes"]);
  await addSkills(storage, ["AWS", "Amazon Web Services"]);
  assert.deepEqual(await skillsIn(storage), ["Kubernetes", "AWS"]);
  await keepSeparate(storage, "Kubernetes");
  assert.deepEqual(await skillsIn(storage), ["Kubernetes", "K8s", "AWS"]);
  await removeSkill(storage, "aws");
  assert.deepEqual((await readMerges(storage)).also, {});
  assert.deepEqual(await skillsIn(storage), ["Kubernetes", "K8s"]);
});

test("a posting's other names are told as it writes them", () => {
  const forms = ["kubernetes", "k8s"];
  assert.deepEqual(namesUsed("Run Kubernetes. K8s daily.", forms, "kubernetes"), ["Kubernetes", "K8s"]);
  assert.deepEqual(namesUsed("Run Kubernetes.", forms, "kubernetes"), []);
  assert.deepEqual(namesUsed("We use C Sharp", ["c#", "csharp", "c sharp"], "c#"), ["C Sharp"]);
  assert.equal(aliasNote(["C Sharp"], "C#"), "The job says \u201cC Sharp\u201d. You have it as C#.");
  assert.match(aliasNote(["Kubernetes", "K8s"]), /listed once/);
  assert.equal(aliasNote(["C#"], "C#"), null);
  assert.equal(aliasNote(["K8s"]), null);
  assert.equal(aliasNote(undefined, "C#"), null);
});
