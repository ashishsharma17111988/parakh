// The + and × buttons on a skill: the person says whether they have it. The
// rating on screen, its saved copy and the tracker are worked out again.

import { cleanUrl, updateApplication } from "../tools/applications.js";
import { addSkill, removeSkill } from "../tools/profile.js";
import { rescore } from "../tools/rescore.js";
import { updateReviewCard } from "../tools/saved-reviews.js";
import { matchFields } from "./save-job.js";

export const MAX_SKILL_CHARS = 60;

export function createSetSkill({ storage, runs }) {
  // runId names the rating the button was on. The free check has none.
  async function updateRating(runId, skill, have) {
    const run = runId ? await runs.current() : null;
    if (run?.id !== runId || run?.status !== "done" || !run.card.match) return;
    const match = rescore(run.card.match, skill, have);
    if (match === run.card.match) return;
    const card = { ...run.card, match };
    await runs.restore({ ...run, card });
    await updateReviewCard(storage, run.id, card);
    await updateApplication(storage, { id: run.id, url: cleanUrl(card.job?.url) }, matchFields(match));
  }

  return async function setSkill({ skill, have, runId }) {
    const name = typeof skill === "string" ? skill.trim() : "";
    if (!name || name.length > MAX_SKILL_CHARS) return { ok: false, error: "That is not a skill name." };
    await (have === true ? addSkill : removeSkill)(storage, name);
    await updateRating(runId, name, have === true);
    return { ok: true };
  };
}
