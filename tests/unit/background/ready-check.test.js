import { test } from "node:test";
import assert from "node:assert/strict";
import { createReadyCheck } from "../../../src/background/ready-check.js";
import { memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

const check = (stored) => createReadyCheck({ storage: memoryStorage(stored) })();

test("a saved profile is enough to start", async () => {
  assert.deepEqual(await check({ profile: sampleProfile }), { ok: true });
});

test("without a resume or LinkedIn text it points to settings", async () => {
  for (const stored of [{}, { profile: { skills: ["Node.js"] } }]) {
    const result = await check(stored);
    assert.equal(result.ok, false);
    assert.match(result.error, /resume or LinkedIn.*Parakh settings/);
  }
});

test("LinkedIn text alone is enough", async () => {
  assert.deepEqual(await check({ profile: { linkedinText: "Backend engineer" } }), { ok: true });
});
