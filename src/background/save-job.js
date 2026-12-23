// Puts a reviewed job in the tracker: as skipped when the review ends, and as
// saved when the user presses the popup's button. Everything stored comes from
// the worker's own record of the review, so a page or the popup cannot supply a
// different score.

import { cleanUrl, saveApplication } from "../tools/applications.js";

// Resolves to null when the review produced no score.
export async function trackRun({ storage, clock }, run, { picked }) {
  const { job, posting, match, requirements = [] } = run?.card ?? {};
  if (!match) return null;

  return saveApplication(
    storage,
    {
      id: run.id,
      savedAt: clock.now().toISOString(),
      title: posting?.title || job?.title || "Untitled job",
      company: posting?.company || undefined,
      url: cleanUrl(job?.url),
      score: match.score,
      matched: match.matched.length,
      missing: match.missing.length,
      notMet: requirements.filter((item) => item.status === "fail").map((item) => item.check),
    },
    { picked },
  );
}

export function createSaveJob({ currentRun, storage, clock }) {
  return async function saveJob() {
    const data = await trackRun({ storage, clock }, await currentRun(), { picked: true });
    return data ? { ok: true, data } : { ok: false, error: "There is no rated job to save. Review a job first." };
  };
}
