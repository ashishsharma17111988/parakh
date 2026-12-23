// Puts the vault together for the real browser. The worker, the settings page
// and the popup all call this, so they share one set of rules about what is
// encrypted and what happens on a reset.

import { createStorage } from "../ports/storage.js";
import { createVaultStorage } from "../ports/vault-storage.js";
import { API_KEY_STORAGE_KEY } from "../background/key-store.js";
import { RUN_KEY } from "../agent/run-view.js";
import { APPLICATIONS_KEY } from "../tools/save-application.js";
import { PROFILE_KEY } from "../tools/profile.js";
import { createVaultService } from "./vault.js";

// Everything the user typed or saved. Settings such as the model name are not secret.
export const PROTECTED_KEYS = [PROFILE_KEY, APPLICATIONS_KEY, API_KEY_STORAGE_KEY];

export function createProtectedStorage(chromeApi) {
  const local = createStorage(chromeApi.storage.local);
  const session = createStorage(chromeApi.storage.session);
  const vault = createVaultService({
    local,
    session,
    clock: { now: () => new Date() },
    onReset: async () => {
      for (const key of PROTECTED_KEYS) await local.remove(key);
      await session.remove(RUN_KEY);
    },
  });
  const storage = createVaultStorage({ storage: local, vault, protectedKeys: PROTECTED_KEYS });
  return { vault, storage };
}
