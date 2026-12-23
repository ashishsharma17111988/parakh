import { test } from "node:test";
import assert from "node:assert/strict";
import { createReadyCheck } from "../../../src/background/ready-check.js";
import { memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

const check = ({ key = "sk-x", allowed = true, profile = sampleProfile } = {}) =>
  createReadyCheck({ keyStore: { get: async () => key }, permissions: { has: async () => allowed }, storage: memoryStorage({ profile }) })();

test("everything in place passes", async () => {
  assert.deepEqual(await check(), { ok: true });
});

test("each missing piece gives its own message that points to settings", async () => {
  for (const [missing, pattern] of [[{ key: null }, /No OpenAI key/], [{ allowed: false }, /not allowed to contact OpenAI/], [{ profile: null }, /No resume/]]) {
    const result = await check(missing);
    assert.equal(result.ok, false);
    assert.match(result.error, pattern);
    assert.match(result.error, /Parakh settings/);
  }
});
