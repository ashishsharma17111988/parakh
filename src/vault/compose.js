// Puts the vault together for the real browser. The worker, the settings page
// and the popup all call this, so they share one set of rules about what is
// encrypted and what happens on a reset.

import { createStorage } from "../ports/storage.js";
import { createVaultStorage } from "../ports/vault-storage.js";
import { FLOATING_KEY, JOB_SITES_KEY } from "../tools/floating-keys.js";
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
// Earlier builds saved an OpenAI key here.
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

// The worker's own, which icons already on pages watch. Nothing personal.
const KEPT_ON_RESET = [FLOATING_KEY, JOB_SITES_KEY];

export function createProtectedStorage(chromeApi) {
  const local = createStorage(chromeApi.storage.local);
  const session = createStorage(chromeApi.storage.session);
  const vault = createVaultService({
    local,
    session,
    clock: { now: () => new Date() },
    // All of it, so that a key added later is not forgotten here.
    onReset: async () => {
      await local.removeAllBut(KEPT_ON_RESET);
      await session.removeAllBut();
    },
  });
  const storage = createVaultStorage({ storage: local, vault, protectedKeys: PROTECTED_KEYS });
  return { vault, storage };
}
