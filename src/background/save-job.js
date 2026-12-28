// Puts a checked or reviewed job in the tracker: as skipped when the review ends, then as
// whatever the popup's Apply, Save or Skip button says. Everything stored comes
// from the worker's own record of the review or the quick check, so a page or
// the popup cannot supply a different score.

import { resumeGaps } from "../tools/rescore.js";
import { cleanUrl, saveApplication, setStatus } from "../tools/applications.js";
import { QUICK_KEY } from "./quick-check.js";

export const matchFields = (match) => ({
  score: match.score,
  matched: match.matched.length,
  missing: match.missing.length,
  missingSkills: resumeGaps(match).map(({ skill, importance }) => ({ skill, importance })),
  matchedSkills: match.matched.map((item) => item.skill),
});

// Resolves to null when the review produced no score.
export async function trackRun({ storage, clock }, run) {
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
      ...matchFields(match),
      notMet: requirements.filter((item) => item.status === "fail").map((item) => item.check),
    },
    { picked: false },
  );
}

// A quick check gives no score, so none is written, and an earlier one stays.
async function trackQuick({ storage, session, clock }, quickId) {
  const checked = ((await session.get(QUICK_KEY)) ?? []).find(({ id }) => id === quickId);
  if (!checked) return null;
  return saveApplication(
    storage,
    {
      id: checked.id,
      savedAt: clock.now().toISOString(),
      title: checked.title || "Untitled job",
      url: cleanUrl(checked.url),
    },
    { picked: false },
  );
}

export function createSaveJob({ currentRun, session, storage, clock, onApplying = async () => {} }) {
  // undo: taking back another mark, which is not the person passing the job over.
  return async function saveJob(choice, quickId, { undo = false } = {}) {
    const data = quickId
      ? await trackQuick({ storage, session, clock }, quickId)
      : await trackRun({ storage, clock }, await currentRun());
    if (!data) return { ok: false, error: "There is no checked job here. Check or review a job first." };
    // An application that went out stays applied.
    if (data.saved.status !== "applied") {
      await setStatus(storage, data.saved.id, choice, { byYou: !undo, now: clock.now() });
      data.saved.status = choice;
      if (choice === "applying") await onApplying(data.saved.id);
    }
    return { ok: true, data };
  };
}
