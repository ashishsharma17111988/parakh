import test from "node:test";
import assert from "node:assert/strict";
import {
  IDLE_LIMIT_MS,
  SESSION_KEY,
  VAULT_KEY,
  VaultLockedError,
  createVaultService,
} from "../../../src/vault/vault.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const PASS = "correct horse battery";

function make() {
  const local = memoryStorage();
  const session = memoryStorage();
  let now = 1_000_000;
  const clock = { now: () => new Date(now) };
  let wiped = 0;
  const vault = createVaultService({
    local,
    session,
    clock,
    kdf: { iterations: 1000 },
    onReset: async () => {
      wiped++;
    },
  });
  return { vault, local, session, advance: (ms) => (now += ms), wiped: () => wiped };
}

test("status moves from none to unlocked, locked and back", async () => {
  const { vault } = make();
  assert.equal(await vault.status(), "none");
  assert.equal((await vault.create(PASS)).ok, true);
  assert.equal(await vault.status(), "unlocked");
  await vault.lock();
  assert.equal(await vault.status(), "locked");
  assert.equal((await vault.unlock("nope nope nope")).ok, false);
  assert.equal(await vault.status(), "locked");
  assert.equal((await vault.unlock(PASS)).ok, true);
  assert.equal(await vault.status(), "unlocked");
});

test("short passphrases are refused and a second create is refused", async () => {
  const { vault } = make();
  assert.match((await vault.create("short")).error, /at least 10/);
  assert.equal(await vault.status(), "none");
  await vault.create(PASS);
  assert.match((await vault.create(PASS)).error, /already set/);
});

test("it locks itself after the idle limit, and use keeps it open", async () => {
  const { vault, advance } = make();
  await vault.create(PASS);
  advance(IDLE_LIMIT_MS - 1000);
  await vault.encrypt("profile", 1);
  advance(IDLE_LIMIT_MS - 1000);
  assert.equal(await vault.status(), "unlocked");
  advance(IDLE_LIMIT_MS + 1);
  assert.equal(await vault.status(), "locked");
  await assert.rejects(vault.encrypt("profile", 1), VaultLockedError);
});

test("locked and unset vaults give helpful errors", async () => {
  const { vault } = make();
  await assert.rejects(vault.encrypt("profile", 1), /not set up/);
  await vault.create(PASS);
  await vault.lock();
  await assert.rejects(vault.encrypt("profile", 1), /locked/);
});

test("data written before a lock reads back after unlocking again", async () => {
  const { vault } = make();
  await vault.create(PASS);
  const blob = await vault.encrypt("profile", { a: 1 });
  await vault.lock();
  await vault.unlock(PASS);
  assert.deepEqual(await vault.decrypt("profile", blob), { a: 1 });
});

test("changing the passphrase needs the old one and keeps data readable", async () => {
  const { vault } = make();
  await vault.create(PASS);
  const blob = await vault.encrypt("profile", "kept");
  assert.equal((await vault.change("wrong wrong wrong", "another long passphrase")).ok, false);
  assert.equal((await vault.change(PASS, "short")).ok, false);
  assert.equal((await vault.change(PASS, "another long passphrase")).ok, true);
  await vault.lock();
  assert.equal((await vault.unlock(PASS)).ok, false);
  assert.equal((await vault.unlock("another long passphrase")).ok, true);
  assert.equal(await vault.decrypt("profile", blob), "kept");
});

test("reset erases the data, the vault record and the session", async () => {
  const { vault, local, session, wiped } = make();
  await vault.create(PASS);
  assert.equal((await vault.reset()).ok, true);
  assert.equal(wiped(), 1);
  assert.equal(await local.get(VAULT_KEY), undefined);
  assert.equal(await session.get(SESSION_KEY), undefined);
  assert.equal(await vault.status(), "none");
});

test("decrypting damaged data gives a plain error without the contents", async () => {
  const { vault } = make();
  await vault.create(PASS);
  const blob = await vault.encrypt("profile", "secret text");
  await assert.rejects(
    vault.decrypt("profile", { ...blob, ct: "AAAA" }),
    (e) => /could not be decrypted/.test(e.message) && !/secret/.test(e.message),
  );
});

test("an optional hint is stored in plain text, trimmed, and shown while locked", async () => {
  const { vault, local } = make();
  assert.equal(await vault.hint(), "");
  assert.equal((await vault.create(PASS, "  first pet plus year  ")).ok, true);
  await vault.lock();
  assert.equal(await vault.hint(), "first pet plus year");
  assert.equal(await local.get("vaultHint"), "first pet plus year");
});

test("a hint that contains the passphrase or is too long is refused", async () => {
  const { vault } = make();
  assert.match((await vault.create(PASS, `it is ${PASS.toUpperCase()}`)).error, /contains your passphrase/);
  assert.match((await vault.create(PASS, "x".repeat(101))).error, /under 100/);
  assert.equal(await vault.status(), "none");
});

test("changing the passphrase replaces or clears the hint, and reset removes it", async () => {
  const { vault } = make();
  await vault.create(PASS, "old hint");
  assert.equal((await vault.change(PASS, "another long passphrase", "new hint")).ok, true);
  assert.equal(await vault.hint(), "new hint");
  await vault.change("another long passphrase", "third long passphrase");
  assert.equal(await vault.hint(), "");
  await vault.change("third long passphrase", "fourth long passphrase", "again");
  await vault.reset();
  assert.equal(await vault.hint(), "");
});
