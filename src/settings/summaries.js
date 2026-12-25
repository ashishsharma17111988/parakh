// The line under each row on the settings list.

import { SERVICES } from "../tools/model-choice.js";

const EMPTY = { resumeText: "", linkedinText: "", skills: [], preferences: { locations: [], workModes: [] } };
const count = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;

// One of resume and LinkedIn is needed, and both are better.
function saved(text, other, otherStep) {
  if (text) return `${count(text.length, "character")} saved`;
  return other ? "Not saved. Adding it gives better results" : `Not saved. Needed unless you ${otherStep}`;
}

export function summaries({ profile, notes, choice, details, saved: answers = [] }) {
  const { resumeText, linkedinText, skills, preferences } = profile ?? EMPTY; // null until something is saved
  return {
    model: choice ? [SERVICES[choice.provider].label, choice.model].filter(Boolean).join(", ") : "Not chosen yet",
    details: details ? "Checked and saved" : "Not set up yet",
    resume: saved(resumeText, linkedinText, "add LinkedIn"),
    linkedin: saved(linkedinText, resumeText, "add a resume"),
    preferences:
      [
        skills.length && count(skills.length, "skill"),
        preferences.locations.join(", "),
        preferences.workModes.join(", "),
      ]
        .filter(Boolean)
        .join(", ") || "Not set yet",
    notes: notes.length ? count(notes.length, "note") : "Nothing yet",
    answers: answers.length ? count(answers.length, "answer") : "Nothing yet",
  };
}
