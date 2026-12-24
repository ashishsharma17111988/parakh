// The vault: a passphrase that protects everything the user saves. The data
// key lives in session storage while unlocked (memory only, gone when the
// browser closes) and the vault locks itself after a period of no use.

import { createVault, decryptItem, encryptItem, rewrapVault, unlockVault } from "./crypto.js";

export const VAULT_KEY = "vault";
export const SESSION_KEY = "vaultSession";
export const IDLE_LIMIT_MS = 30 * 60 * 1000;
export const HINT_KEY = "vaultHint";
export const MIN_PASSPHRASE_LENGTH = 10;
export const MAX_HINT_LENGTH = 100;

export class VaultLockedError extends Error {
  constructor(message) {
    super(message);
    this.name = "VaultLockedError";
    this.code = "vault_locked";
  }
}

const fail = (error) => ({ ok: false, error });
const TOO_SHORT = `Use at least ${MIN_PASSPHRASE_LENGTH} characters. A few random words joined together works well.`;

// The hint is stored in plain text so it can show while locked. It is optional.
// Returns an error message, or null when the hint is fine.
function hintProblem(hint, passphrase) {
  if (hint === "") return null;
  if (hint.length > MAX_HINT_LENGTH) return `Keep the hint under ${MAX_HINT_LENGTH} characters.`;
  if (hint.toLowerCase().includes(passphrase.toLowerCase()))
    return "The hint contains your passphrase. Write something that only jogs your memory.";
  return null;
}
const cleanHint = (hint) => (typeof hint === "string" ? hint.trim() : "");

export function createVaultService({ local, session, clock, kdf = {}, onReset = async () => {} }) {
  let queue = Promise.resolve();
  const serialise = (job) => {
    const run = queue.then(job);
    queue = run.catch(() => {});
    return run;
  };

  async function startSession(dek) {
    await session.set(SESSION_KEY, { dek, lastUsed: clock.now().getTime() });
  }

  async function currentDek() {
    const open = await session.get(SESSION_KEY);
    if (!open) return null;
    if (clock.now().getTime() - open.lastUsed > IDLE_LIMIT_MS) {
      await session.remove(SESSION_KEY);
      return null;
    }
    await session.set(SESSION_KEY, { ...open, lastUsed: clock.now().getTime() });
    return open.dek;
  }

  async function requireDek() {
    if ((await local.get(VAULT_KEY)) === undefined)
      throw new VaultLockedError("Parakh is not set up yet. Open Parakh settings and create a passphrase.");
    const dek = await currentDek();
    if (!dek) throw new VaultLockedError("Parakh is locked. Enter your passphrase in Parakh settings or the popup.");
    return dek;
  }

  return {
    async status() {
      if ((await local.get(VAULT_KEY)) === undefined) return "none";
      return (await currentDek()) ? "unlocked" : "locked";
    },

    async hint() {
      const hint = await local.get(HINT_KEY);
      return typeof hint === "string" ? hint : "";
    },

    create: (passphrase, hintText = "") =>
      serialise(async () => {
        if (typeof passphrase !== "string" || passphrase.length < MIN_PASSPHRASE_LENGTH) return fail(TOO_SHORT);
        const hint = cleanHint(hintText);
        const problem = hintProblem(hint, passphrase);
        if (problem) return fail(problem);
        if ((await local.get(VAULT_KEY)) !== undefined)
          return fail("A passphrase is already set. Unlock instead, or reset Parakh.");
        const { record, dek } = await createVault(passphrase, kdf);
        await local.set(VAULT_KEY, record);
        if (hint) await local.set(HINT_KEY, hint);
        await startSession(dek);
        return { ok: true, data: { status: "unlocked" } };
      }),

    unlock: (passphrase) =>
      serialise(async () => {
        const record = await local.get(VAULT_KEY);
        if (record === undefined) return fail("No passphrase is set yet. Create one first.");
        const dek = typeof passphrase === "string" ? await unlockVault(passphrase, record) : null;
        if (!dek) return fail("That passphrase is not right. Try again.");
        await startSession(dek);
        return { ok: true, data: { status: "unlocked" } };
      }),

    lock: () => serialise(() => session.remove(SESSION_KEY)),

    change: (oldPassphrase, newPassphrase, hintText = "") =>
      serialise(async () => {
        if (typeof newPassphrase !== "string" || newPassphrase.length < MIN_PASSPHRASE_LENGTH) return fail(TOO_SHORT);
        const hint = cleanHint(hintText);
        const problem = hintProblem(hint, newPassphrase);
        if (problem) return fail(problem);
        const record = await local.get(VAULT_KEY);
        const dek = record && typeof oldPassphrase === "string" ? await unlockVault(oldPassphrase, record) : null;
        if (!dek) return fail("The current passphrase is not right. Try again.");
        await local.set(VAULT_KEY, await rewrapVault(dek, newPassphrase, kdf));
        if (hint) await local.set(HINT_KEY, hint);
        else await local.remove(HINT_KEY);
        return { ok: true, data: { status: "unlocked" } };
      }),

    // For a forgotten passphrase. The data cannot be recovered, so it is erased.
    reset: () =>
      serialise(async () => {
        await session.remove(SESSION_KEY);
        await onReset();
        await local.remove(VAULT_KEY);
        await local.remove(HINT_KEY);
        return { ok: true, data: { status: "none" } };
      }),

    async encrypt(name, value) {
      return encryptItem(await requireDek(), name, value);
    },

    async decrypt(name, blob) {
      try {
        return await decryptItem(await requireDek(), name, blob);
      } catch (error) {
        if (error instanceof VaultLockedError) throw error;
        throw new Error(
          `Saved data "${name}" could not be decrypted. Reset Parakh in settings if this keeps happening.`,
        );
      }
    },
  };
}
