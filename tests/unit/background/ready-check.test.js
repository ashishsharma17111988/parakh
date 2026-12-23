import { test } from "node:test";
import assert from "node:assert/strict";
import { createReadyCheck } from "../../../src/background/ready-check.js";
import { memoryStorage, sampleProfile } from "../../helpers/memory-storage.js";

const check = (stored) => createReadyCheck({ storage: memoryStorage(stored) })();

test("a saved profile is enough to start", async () => {
  assert.deepEqual(await check({ profile: sampleProfile }), { ok: true });
});

test("without a resume it points to settings", async () => {
  const result = await check({});
  assert.equal(result.ok, false);
  assert.match(result.error, /No resume.*Parakh settings/);
});
