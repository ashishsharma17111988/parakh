// Puts the saved rating of the page in front back on screen, without a model
// call. It becomes the current run, so Apply, Save and Skip work as usual.

import { readProfile } from "../tools/profile.js";
import { findReview, stampOf } from "../tools/saved-reviews.js";

export function createOpenSaved({ storage, runs }) {
  return async function openSaved({ url }) {
    const review = await findReview(storage, url);
    if (!review) return { ok: true, data: { found: false } };
    const run = {
      id: review.id,
      startedAt: review.reviewedAt,
      status: "done",
      steps: [],
      card: review.card,
      error: null,
      savedAt: review.reviewedAt,
      profileChanged: review.stamp !== stampOf(await readProfile(storage)),
    };
    return { ok: true, data: { found: await runs.restore(run) } };
  };
}
