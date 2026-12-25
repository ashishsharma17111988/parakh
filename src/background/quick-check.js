// Runs the free check on the job in front. Nothing leaves the browser.

import { hasExperience, readProfile } from "../tools/profile.js";
import { quickCheck } from "../tools/quick-check.js";

export function createQuickCheck({ storage, jobPage }) {
  return async function check({ pastedText }) {
    const profile = await readProfile(storage);
    if (!hasExperience(profile))
      return { ok: false, error: "Add your resume or LinkedIn profile in Parakh settings first." };
    const page = await jobPage({ pastedText });
    return page.ok ? { ok: true, data: quickCheck(page.data, profile) } : page;
  };
}
