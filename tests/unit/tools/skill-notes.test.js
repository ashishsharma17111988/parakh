import { test } from "node:test";
import assert from "node:assert/strict";
import { listSkillNotes, removeSkillNote, saveSkillNote } from "../../../src/tools/skill-notes.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

test("one note per skill, newest first, and each can be removed", async () => {
  const storage = memoryStorage();
  await saveSkillNote(storage, { skill: "go", done: "a" });
  await saveSkillNote(storage, { skill: "rust", done: "b" });
  await saveSkillNote(storage, { skill: "go", done: "c" });
  assert.deepEqual(
    (await listSkillNotes(storage)).map((note) => note.done),
    ["c", "b"],
  );
  await removeSkillNote(storage, "go");
  assert.deepEqual(
    (await listSkillNotes(storage)).map((note) => note.skill),
    ["rust"],
  );
});
