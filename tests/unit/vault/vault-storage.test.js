import test from "node:test";
import assert from "node:assert/strict";
import { createVaultStorage } from "../../../src/ports/vault-storage.js";
import { createVaultService } from "../../../src/vault/vault.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

async function make() {
  const local = memoryStorage();
  const vault = createVaultService({
    local,
    session: memoryStorage(),
    clock: { now: () => new Date(0) },
    kdf: { iterations: 1000 },
  });
  await vault.create("correct horse battery");
  const storage = createVaultStorage({ storage: local, vault, protectedKeys: ["profile", "apiKey"] });
  return { local, vault, storage };
}

test("protected values are stored encrypted and read back plain", async () => {
  const { local, storage } = await make();
  await storage.set("profile", { resumeText: "Asha Rao" });
  assert.ok(!JSON.stringify(local.data.profile).includes("Asha"));
  assert.deepEqual(await storage.get("profile"), { resumeText: "Asha Rao" });
});

test("other keys pass through untouched", async () => {
  const { local, storage } = await make();
  await storage.set("settings", { model: "gpt-4o-mini" });
  assert.deepEqual(local.data.settings, { model: "gpt-4o-mini" });
});

test("reads and writes of protected keys fail while locked, but has() still works", async () => {
  const { vault, storage } = await make();
  await storage.set("apiKey", "sk-x");
  await vault.lock();
  await assert.rejects(storage.get("apiKey"), /locked/);
  await assert.rejects(storage.set("apiKey", "y"), /locked/);
  assert.equal(await storage.has("apiKey"), true);
  assert.equal(await storage.has("profile"), false);
});

test("update is serialised and encrypts", async () => {
  const { local, storage } = await make();
  await Promise.all([1, 2, 3].map((n) => storage.update("profile", (cur = []) => [...cur, n])));
  assert.deepEqual(await storage.get("profile"), [1, 2, 3]);
  assert.equal(typeof local.data.profile.ct, "string");
});

test("sealExisting encrypts plain values saved before the vault", async () => {
  const local = memoryStorage({ profile: { resumeText: "old plain" }, apiKey: "sk-old" });
  const vault = createVaultService({
    local,
    session: memoryStorage(),
    clock: { now: () => new Date(0) },
    kdf: { iterations: 1000 },
  });
  await vault.create("correct horse battery");
  const storage = createVaultStorage({ storage: local, vault, protectedKeys: ["profile", "apiKey"] });
  assert.deepEqual(await storage.get("profile"), { resumeText: "old plain" });
  await storage.sealExisting();
  assert.ok(!JSON.stringify(local.data).includes("old plain"));
  assert.ok(!JSON.stringify(local.data).includes("sk-old"));
  assert.equal(await storage.get("apiKey"), "sk-old");
});
