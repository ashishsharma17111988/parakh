// Runs the free check on the job in front. Nothing leaves the browser. Which job
// it was is noted, so Apply, Save and Skip can put it in the tracker.

import { hasExperience, readProfile } from "../tools/profile.js";
import { quickCheck } from "../tools/quick-check.js";

export const QUICK_KEY = "quickChecks"; // session: the last few jobs checked
const KEPT = 10;

export function createQuickCheck({ storage, jobPage, session, newId }) {
  return async function check({ pastedText }) {
    const profile = await readProfile(storage);
    if (!hasExperience(profile))
      return { ok: false, error: "Add your resume or LinkedIn profile in Parakh settings first." };
    const page = await jobPage({ pastedText });
    if (!page.ok) return page;
    const id = newId();
    const { title, url } = page.data;
    const earlier = (await session.get(QUICK_KEY)) ?? [];
    await session.set(QUICK_KEY, [{ id, title, url }, ...earlier].slice(0, KEPT));
    return { ok: true, data: { ...quickCheck(page.data, profile), id } };
  };
}
