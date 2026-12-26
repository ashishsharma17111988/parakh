import { test } from "node:test";
import assert from "node:assert/strict";
import { createSkillsSource, SKILLS_SOURCE_KEY } from "../../../src/tools/skills-source.js";

function memory() {
  const data = {};
  return {
    data,
    get: async (key) => data[key],
    set: async (key, value) => void (data[key] = value),
    remove: async (key) => void delete data[key],
  };
}

test("a changed text is new once, also after the page is reopened", async () => {
  const storage = memory();
  const source = createSkillsSource(storage);
  assert.equal(await source.isNew("Node.js engineer"), true);
  assert.equal(await source.isNew("Node.js engineer"), false);
  assert.equal(await createSkillsSource(storage).isNew("Node.js engineer"), false);
  assert.equal(await createSkillsSource(storage).isNew("Node.js and Kafka engineer"), true);
});

test("two loads at the same moment ask once", async () => {
  const source = createSkillsSource(memory());
  assert.deepEqual(await Promise.all([source.isNew("Kafka"), source.isNew("Kafka")]), [true, false]);
});

test("the text is not stored, and removing it makes the same text new again", async () => {
  const storage = memory();
  const source = createSkillsSource(storage);
  await source.isNew("Secret employer history");
  assert.doesNotMatch(storage.data[SKILLS_SOURCE_KEY], /Secret/);
  assert.equal(await source.isNew(""), false);
  assert.equal(SKILLS_SOURCE_KEY in storage.data, false);
  assert.equal(await source.isNew("Secret employer history"), true);
});
