// What must be in place before a review can start. Checking first means the
// user gets a plain message instead of a run that fails halfway.

import { hasExperience, readProfile } from "../tools/profile.js";

const fail = (error) => ({ ok: false, error });

export function createReadyCheck({ storage }) {
  return async function checkReady() {
    if (!hasExperience(await readProfile(storage)))
      return fail("Add your resume or LinkedIn profile in Parakh settings first.");
    return { ok: true };
  };
}
