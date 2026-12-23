import test from "node:test";
import assert from "node:assert/strict";
import { createGetMyProfileTool } from "../../../src/tools/get-my-profile.js";
import { MAX_RESUME_CHARS } from "../../../src/tools/profile.js";
import { memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

test("returns the saved profile", async () => {
  const tool = createGetMyProfileTool({ storage: memoryStorage({ profile: sampleProfile }) });
  const r = await tool.run({});
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.skills, sampleProfile.skills);
  assert.equal(r.data.resumeTruncated, false);
});

test("helpful error when no resume is saved", async () => {
  const r = await createGetMyProfileTool({ storage: memoryStorage() }).run({});
  assert.equal(r.ok, false);
  assert.match(r.error, /settings/);
});

test("long resumes are truncated and flagged", async () => {
  const profile = { ...sampleProfile, resumeText: "x".repeat(MAX_RESUME_CHARS + 50) };
  const r = await createGetMyProfileTool({ storage: memoryStorage({ profile }) }).run({});
  assert.equal(r.data.resumeText.length, MAX_RESUME_CHARS);
  assert.equal(r.data.resumeTruncated, true);
});

test("returns the LinkedIn text and works with LinkedIn text alone", async () => {
  const profile = { linkedinText: "Asha Rao, Backend Engineer", skills: [] };
  const r = await createGetMyProfileTool({ storage: memoryStorage({ profile }) }).run({});
  assert.equal(r.ok, true);
  assert.equal(r.data.linkedinText, "Asha Rao, Backend Engineer");
});
