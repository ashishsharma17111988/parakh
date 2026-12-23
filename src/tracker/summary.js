// The numbers and labels the tracker shows. Pure, so it is tested without a browser.

import { STATUSES } from "../tools/applications.js";

export function matchBand(score) {
  if (score >= 70) return { label: "Strong match", tone: "good" };
  if (score >= 40) return { label: "Partial match", tone: "fair" };
  return { label: "Low match", tone: "low" };
}

export function summarize(jobs) {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const job of jobs) counts[job.status] += 1;
  const average = jobs.length === 0 ? 0 : Math.round(jobs.reduce((sum, job) => sum + job.score, 0) / jobs.length);
  return { total: jobs.length, average, counts };
}
