// Runs the free check on the job in front. Nothing leaves the browser.

import { readProfile } from "../tools/profile.js";
import { quickCheck } from "../tools/quick-check.js";

export function createQuickCheck({ storage, jobPage }) {
  return async function check({ pastedText }) {
    const profile = await readProfile(storage);
    if (!profile) return { ok: false, error: "No resume is saved yet. Add it in Parakh settings." };
    const page = await jobPage({ pastedText });
    return page.ok ? { ok: true, data: quickCheck(page.data, profile) } : page;
  };
}
