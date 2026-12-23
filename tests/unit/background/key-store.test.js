import test from "node:test";
import assert from "node:assert/strict";
import { createKeyStore } from "../../../src/background/key-store.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const KEY = "sk-proj-abcdefghijklmnopqrstuvwxyz_0123-45";

test("save, status, get and remove", async () => {
  const store = createKeyStore(memoryStorage());
  assert.equal(await store.isSaved(), false);
  assert.deepEqual(await store.save(`  ${KEY}\n`), { ok: true, data: { saved: true } });
  assert.equal(await store.isSaved(), true);
  assert.equal(await store.get(), KEY);
  assert.deepEqual(await store.remove(), { ok: true, data: { saved: false } });
  assert.equal(await store.isSaved(), false);
});

test("bad keys are refused, saved nothing, and never echoed", async () => {
  const storage = memoryStorage();
  const store = createKeyStore(storage);
  for (const bad of ["", "hello world", "sk-short", 42, undefined, `sk-${"a".repeat(300)}`, "pk-abcdefghijklmnopqrstuvwxyz"]) {
    const r = await store.save(bad);
    assert.equal(r.ok, false);
    assert.match(r.error, /sk-/);
    if (typeof bad === "string" && bad.length > 3) assert.ok(!r.error.includes(bad));
  }
  assert.equal(await store.isSaved(), false);
});
