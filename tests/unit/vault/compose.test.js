import { test } from "node:test";
import assert from "node:assert/strict";
import { createProtectedStorage } from "../../../src/vault/compose.js";
import { FLOATING_KEY } from "../../../src/tools/floating-keys.js";
import { createSkillsSource } from "../../../src/tools/skills-source.js";

function fakeArea() {
  const data = {};
  return {
    data,
    get: async (key) => (key === null ? { ...data } : key in data ? { [key]: data[key] } : {}),
    set: async (values) => void Object.assign(data, values),
    remove: async (keys) => [keys].flat().forEach((key) => delete data[key]),
  };
}

test("reset leaves nothing about the person, so the same resume is read as new", async () => {
  const local = fakeArea();
  const session = fakeArea();
  const { vault, storage } = createProtectedStorage({ storage: { local, session } });
  await vault.create("correct horse battery");
  await storage.set("profile", { resumeText: "Asha" });
  await local.set({ [FLOATING_KEY]: true });
  await session.set({ quickChecks: [{ title: "Engineer", url: "https://jobs.example/1" }] });
  assert.equal(await createSkillsSource(storage).isNew("Asha"), true);

  await vault.reset();

  assert.deepEqual(local.data, { [FLOATING_KEY]: true });
  assert.deepEqual(session.data, {});
  assert.equal(await createSkillsSource(storage).isNew("Asha"), true);
});
