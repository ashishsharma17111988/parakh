// The line under each row on the settings list.

import { SERVICES } from "../tools/model-choice.js";

const EMPTY = { resumeText: "", linkedinText: "", skills: [], preferences: { locations: [], workModes: [] } };
const count = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;

export function summaries({ profile, notes, choice, details }) {
  const { resumeText, linkedinText, skills, preferences } = profile ?? EMPTY; // null until something is saved
  return {
    model: choice ? [SERVICES[choice.provider].label, choice.model].filter(Boolean).join(", ") : "Not chosen yet",
    details: details ? "Checked and saved" : "Not set up yet",
    resume: resumeText ? `${count(resumeText.length, "character")} saved` : "Not saved yet",
    linkedin: linkedinText ? `${count(linkedinText.length, "character")} saved` : "Not saved yet",
    preferences:
      [
        skills.length && count(skills.length, "skill"),
        preferences.locations.join(", "),
        preferences.workModes.join(", "),
      ]
        .filter(Boolean)
        .join(", ") || "Not set yet",
    notes: notes.length ? count(notes.length, "note") : "Nothing yet",
  };
}
