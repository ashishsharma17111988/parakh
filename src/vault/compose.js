// Puts the vault together for the real browser. The worker, the settings page
// and the popup all call this, so they share one set of rules about what is
// encrypted and what happens on a reset.

import { createStorage } from "../ports/storage.js";
import { createVaultStorage } from "../ports/vault-storage.js";
import { RUN_KEY, TRACE_KEY } from "../agent/run-view.js";
import { FILL_CACHE_KEY } from "../tools/fill-cache.js";
import { CALL_LIMIT_KEY } from "../tools/call-limit.js";
import { MODEL_KEY } from "../tools/model-choice.js";
import { APPLICATIONS_KEY } from "../tools/applications.js";
import { DETAILS_KEY, DRAFT_KEY } from "../tools/details.js";
import { RESUME_FILE_KEY } from "../tools/resume-file.js";
import { PROFILE_KEY, SKILL_MERGES_KEY } from "../tools/profile.js";
import { REVIEWS_KEY } from "../tools/saved-reviews.js";
import { SKILL_NOTES_KEY } from "../tools/skill-notes.js";
import { createVaultService } from "./vault.js";
import { SAVED_ANSWERS_KEY } from "../tools/answer-bank.js";

// Everything the user typed or saved, including a model service's key.
// Earlier builds saved an OpenAI key here. Reset still erases it.
const OLD_KEY = "apiKey";
export const PROTECTED_KEYS = [
  PROFILE_KEY,
  SKILL_MERGES_KEY,
  DETAILS_KEY,
  DRAFT_KEY,
  RESUME_FILE_KEY,
  APPLICATIONS_KEY,
  SKILL_NOTES_KEY,
  MODEL_KEY,
  CALL_LIMIT_KEY,
  REVIEWS_KEY,
  SAVED_ANSWERS_KEY,
  OLD_KEY,
];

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
      await session.remove(TRACE_KEY);
      await session.remove(FILL_CACHE_KEY);
    },
  });
  const storage = createVaultStorage({ storage: local, vault, protectedKeys: PROTECTED_KEYS });
  return { vault, storage };
}
