// The popup's save button. Everything saved comes from the worker's own record
// of the review, so a page or the popup cannot supply a different score.

import { cleanUrl, saveApplication } from "../tools/applications.js";

export function createSaveJob({ currentRun, storage, clock }) {
  return async function saveJob() {
    const run = await currentRun();
    const { job, posting, match, requirements = [] } = run?.card ?? {};
    if (!match) return { ok: false, error: "There is no rated job to save. Review a job first." };

    const data = await saveApplication(storage, {
      id: run.id,
      savedAt: clock.now().toISOString(),
      title: posting?.title || job?.title || "Untitled job",
      company: posting?.company || undefined,
      url: cleanUrl(job?.url),
      score: match.score,
      matched: match.matched.length,
      missing: match.missing.length,
      notMet: requirements.filter((item) => item.status === "fail").map((item) => item.check),
    });
    return { ok: true, data };
  };
}
