// A storage that encrypts the protected keys on the way in and decrypts them on
// the way out. Everything else passes straight through. Used in place of the
// plain storage by every module that touches the user's data.

import { isBlob } from "../vault/crypto.js";

export function createVaultStorage({ storage, vault, protectedKeys }) {
  const guarded = new Set(protectedKeys);
  let queue = Promise.resolve();

  async function read(key) {
    const raw = await storage.get(key);
    if (!guarded.has(key) || raw === undefined) return raw;
    return isBlob(raw) ? vault.decrypt(key, raw) : raw; // plain values from before the vault existed
  }

  async function write(key, value) {
    await storage.set(key, guarded.has(key) ? await vault.encrypt(key, value) : value);
  }

  return {
    get: read,
    set: write,
    remove: (key) => storage.remove(key),
    has: async (key) => (await storage.get(key)) !== undefined,

    update(key, updater) {
      const run = queue.then(async () => {
        const next = await updater(await read(key));
        await write(key, next);
        return next;
      });
      queue = run.catch(() => {});
      return run;
    },

    // After the vault is created, encrypt anything saved before it existed.
    async sealExisting() {
      for (const key of guarded) {
        const raw = await storage.get(key);
        if (raw !== undefined && !isBlob(raw)) await write(key, raw);
      }
    },
  };
}
