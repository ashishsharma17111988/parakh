import { test } from "node:test";
import assert from "node:assert/strict";
import { pageFromHash, showPages, pageTitle, PAGES } from "../../../src/settings/pages.js";
import { summaries } from "../../../src/settings/summaries.js";
import { normalizeProfile } from "../../../src/tools/profile.js";

test("each address opens one page, and anything else the list", () => {
  assert.equal(pageFromHash("#resume"), "resume");
  assert.equal(pageFromHash("#nope"), "home");
  const part = (page) => ({ dataset: { page }, hidden: false });
  const parts = [part("home"), part("resume linkedin"), part("notes")];
  showPages({ querySelectorAll: () => parts }, "linkedin");
  assert.deepEqual(
    parts.map((p) => p.hidden),
    [true, false, true],
  );
});

test("the list says what is saved", () => {
  const lines = summaries({
    profile: normalizeProfile({ resumeText: "abc", skills: ["SQL"] }),
    notes: [{}, {}],
    choice: { provider: "ollama", model: "llama3.2" },
  });
  assert.equal(lines.model, "Ollama (on this computer), llama3.2");
  assert.equal(lines.resume, "3 characters saved");
  assert.equal(lines.preferences, "1 skill");
  assert.equal(lines.notes, "2 notes");
  assert.equal(lines.linkedin, "Not saved. Adding it gives better results");
  assert.equal(
    summaries({ profile: null, notes: [], choice: null }).resume,
    "Not saved. Needed unless you add LinkedIn",
  );
});

test("each page is headed by its own name", () => {
  assert.equal(pageTitle("home"), "Settings");
  for (const page of PAGES) assert.ok(pageTitle(page) && pageTitle(page) !== "Settings", page);
});
