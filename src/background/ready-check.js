// What must be in place before a review can start. Checking first means the
// user gets a plain message instead of a run that fails halfway.

import { readProfile } from "../tools/profile.js";

const fail = (error) => ({ ok: false, error });

export function createReadyCheck({ storage }) {
  return async function checkReady() {
    if (!(await readProfile(storage))) return fail("No resume is saved yet. Add it in Parakh settings.");
    return { ok: true };
  };
}
