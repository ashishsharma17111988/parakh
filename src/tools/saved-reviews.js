// The last rating of each job page, so opening it again costs no model call.
// Only the rating card is kept, never the page text, and the key is encrypted.

import { cleanUrl } from "./applications.js";

export const REVIEWS_KEY = "reviews";
export const MAX_REVIEWS = 50;

const asList = (value) => (Array.isArray(value) ? value : []);

// A short fingerprint of the profile, to tell whether it changed since a
// review. It is not for security.
export function stampOf(profile) {
  let hash = 2166136261;
  for (const char of JSON.stringify(profile ?? null)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

export async function saveReview(storage, run, profile) {
  const url = cleanUrl(run?.card?.job?.url);
  if (run?.status !== "done" || !run.card.match || !url) return;
  const review = { url, id: run.id, reviewedAt: run.startedAt, card: run.card, stamp: stampOf(profile) };
  await storage.update(REVIEWS_KEY, (current) =>
    [review, ...asList(current).filter((entry) => entry.url !== url)].slice(0, MAX_REVIEWS),
  );
}

// Keeps a rating in step with a skill added or removed since. The stamp stays,
// so the review still says the profile changed.
export async function updateReviewCard(storage, id, card) {
  await storage.update(REVIEWS_KEY, (current) =>
    asList(current).map((entry) => (entry.id === id ? { ...entry, card } : entry)),
  );
}

export async function findReview(storage, raw) {
  const url = cleanUrl(raw);
  return (url && asList(await storage.get(REVIEWS_KEY)).find((entry) => entry.url === url)) || null;
}
