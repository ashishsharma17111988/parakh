import test from "node:test";
import assert from "node:assert/strict";
import { createVault, decryptItem, encryptItem, isBlob, rewrapVault, unlockVault } from "../../../src/vault/crypto.js";

const fast = { iterations: 1000 }; // production uses 600000; the logic is the same

test("the right passphrase unlocks and the wrong one does not", async () => {
  const { record, dek } = await createVault("correct horse battery", fast);
  assert.equal(await unlockVault("correct horse battery", record), dek);
  assert.equal(await unlockVault("wrong passphrase!", record), null);
  assert.equal(record.kdf.iterations, 1000);
});

test("items round trip and every encryption uses a new iv", async () => {
  const { dek } = await createVault("correct horse battery", fast);
  const a = await encryptItem(dek, "profile", { resumeText: "Asha" });
  const b = await encryptItem(dek, "profile", { resumeText: "Asha" });
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ct, b.ct);
  assert.deepEqual(await decryptItem(dek, "profile", a), { resumeText: "Asha" });
  assert.ok(isBlob(a));
  assert.ok(!JSON.stringify(a).includes("Asha"));
});

test("a blob moved to another name fails to decrypt", async () => {
  const { dek } = await createVault("correct horse battery", fast);
  const blob = await encryptItem(dek, "profile", "x");
  await assert.rejects(decryptItem(dek, "apiKey", blob));
});

test("a changed blob or a different data key fails to decrypt", async () => {
  const one = await createVault("correct horse battery", fast);
  const two = await createVault("correct horse battery", fast);
  const blob = await encryptItem(one.dek, "profile", "secret");
  await assert.rejects(decryptItem(two.dek, "profile", blob));
  const flipped = { ...blob, ct: (blob.ct[0] === "A" ? "B" : "A") + blob.ct.slice(1) };
  await assert.rejects(decryptItem(one.dek, "profile", flipped));
});

test("changing the passphrase keeps the same data key", async () => {
  const { record, dek } = await createVault("old passphrase here", fast);
  const next = await rewrapVault(await unlockVault("old passphrase here", record), "new passphrase here", fast);
  assert.equal(await unlockVault("new passphrase here", next), dek);
  assert.equal(await unlockVault("old passphrase here", next), null);
  assert.notEqual(next.kdf.salt, record.kdf.salt);
});

test("isBlob rejects other shapes", () => {
  for (const value of [null, undefined, "x", {}, { v: 2, iv: "a", ct: "b" }, { v: 1, iv: 1, ct: "b" }])
    assert.equal(isBlob(value), false);
});

test("a large item, such as a kept resume file, can be saved and read back", async () => {
  const { dek } = await createVault("correct horse battery", { iterations: 1000 });
  const value = { data: "x".repeat(1_000_000) };
  assert.deepEqual(await decryptItem(dek, "resumeFile", await encryptItem(dek, "resumeFile", value)), value);
});
