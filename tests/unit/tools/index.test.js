import test from "node:test";
import assert from "node:assert/strict";
import { createTools } from "../../../src/tools/index.js";
import { createRegistry } from "../../../src/agent/registry.js";
import { createRunState } from "../../../src/agent/run-state.js";
import { buildSystemPrompt } from "../../../src/agent/prompts.js";
import { memoryStorage, sampleProfile, jobText } from "../../helpers/memory-storage.js";

const deps = () => ({
  storage: memoryStorage({ profile: sampleProfile }),
  runState: createRunState(),
  clock: { now: () => new Date("2026-06-01T00:00:00Z") },
  newId: () => "id",
  readPage: async () => ({ ok: true, data: { title: "Job", url: "https://x.example/1", text: jobText } }),
});

test("every descriptor has names, descriptions and described properties", () => {
  for (const { descriptor } of createTools(deps())) {
    assert.match(descriptor.name, /^[a-z_]+$/);
    assert.ok(descriptor.description.length > 30, descriptor.name);
    const walk = (schema, where) => {
      for (const [key, prop] of Object.entries(schema.properties ?? {})) {
        assert.ok(prop.description, `${where}.${key} needs a description`);
        if (prop.type === "object") walk(prop, `${where}.${key}`);
        if (prop.type === "array" && prop.items?.type === "object") walk(prop.items, `${where}.${key}[]`);
      }
    };
    walk(descriptor.parameters, descriptor.name);
  }
});

test("tools named in the system prompt exist", () => {
  const names = new Set(createTools(deps()).map((t) => t.descriptor.name));
  const named = buildSystemPrompt().match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
  for (const name of named) assert.ok(names.has(name), name);
});

test("the registry runs a full review flow through the real tools", async () => {
  const d = deps();
  const registry = createRegistry(createTools(d));
  assert.equal((await registry.run("get_job_page", "{}")).ok, true);
  const exp = await registry.run("calculate_experience", JSON.stringify({ roles: [{ start: "2018-01", end: "2025-12" }] }));
  assert.equal(exp.ok, true);
  const match = await registry.run("match_skills", JSON.stringify({ skills: [{ skill: "Node.js", evidence: "Strong Node.js and TypeScript required" }] }));
  assert.equal(match.data.score, 100);
  const saved = await registry.run("save_application", JSON.stringify({ title: "Senior Backend Engineer", company: "Acme" }));
  assert.equal(saved.data.saved.score, 100);
  const bad = await registry.run("match_skills", JSON.stringify({ skills: [] }));
  assert.equal(bad.ok, false);
});
