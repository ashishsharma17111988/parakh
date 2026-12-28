// How a finished job is described, in the popup and in the notice on its page.

import { shortDate } from "../ui/dates.js";

export function skippedWhy({ score, missing, skippedAt }) {
  const parts = [];
  if (score !== undefined) {
    const skills = missing ? `, ${missing} ${missing === 1 ? "skill" : "skills"} missing` : "";
    parts.push(`${score < 70 ? "Not a match: " : ""}${score} out of 100${skills}.`);
  }
  parts.push(`Skipped on ${shortDate(skippedAt)}.`);
  return parts.join(" ");
}

export function closedWhy({ closedAt, closedSeen }) {
  if (!closedAt) return "";
  return `${closedSeen ? "Parakh saw the closed notice" : "You marked it closed"} on ${shortDate(closedAt)}.`;
}
