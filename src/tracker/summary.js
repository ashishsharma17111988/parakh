// The numbers and labels the tracker shows. Pure, so it is tested without a browser.

import { STATUSES } from "../tools/applications.js";

// A job picked from the quick check has no score.
export function matchBand(score) {
  if (score === undefined) return { label: "Not scored", tone: "quiet" };
  if (score >= 70) return { label: "Strong match", tone: "good" };
  if (score >= 40) return { label: "Partial match", tone: "fair" };
  return { label: "Low match", tone: "low" };
}

export function summarize(jobs) {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const job of jobs) counts[job.status] += 1;
  const scores = jobs.map((job) => job.score).filter((score) => score !== undefined);
  const average = scores.length === 0 ? 0 : Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
  return { total: jobs.length, average, counts };
}
