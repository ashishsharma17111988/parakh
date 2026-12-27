// What must be in place before a review can start. Checking first means the
// user gets a plain message instead of a run that fails halfway.

import { fail } from "../tools/result.js";
import { hasExperience, readProfile } from "../tools/profile.js";

export function createReadyCheck({ storage }) {
  return async function checkReady() {
    if (!hasExperience(await readProfile(storage)))
      return fail("Add your resume or LinkedIn profile in Parakh settings first.");
    return { ok: true };
  };
}
