// What must be in place before a review can start. Checking first means the
// user gets a plain message instead of a run that fails halfway.

import { readProfile } from "../tools/profile.js";

const fail = (error) => ({ ok: false, error });

export function createReadyCheck({ keyStore, permissions, storage }) {
  return async function checkReady() {
    if (!(await keyStore.get())) return fail("No OpenAI key is saved. Add one in Parakh settings.");
    if (!(await permissions.has())) return fail("Parakh is not allowed to contact OpenAI yet. Open Parakh settings and press Allow Parakh to contact OpenAI.");
    if (!(await readProfile(storage))) return fail("No resume is saved yet. Add it in Parakh settings.");
    return { ok: true };
  };
}
