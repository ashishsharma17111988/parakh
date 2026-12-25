// The "Get started" list on the settings page: what a new person does, in
// order, and which of it is done. Worked out from what is saved, so it ticks
// itself off and never needs its own progress record.

import { SERVICES } from "../tools/model-choice.js";
import { hasExperience } from "../tools/profile.js";

export const GUIDE_HIDDEN_KEY = "guideHidden"; // a plain yes or no, nothing personal

export function guideSteps({ profile, choice, details, reviewed }) {
  const prefs = profile?.preferences;
  const steps = [
    {
      title: "Choose your AI model",
      note: "Parakh uses it to review jobs and draft your details.",
      done: Boolean(choice),
      doneNote: choice ? SERVICES[choice.provider].label : "",
      actions: [["Choose model", "#model"]],
    },
    {
      title: "Add your resume or LinkedIn profile",
      note: "One is needed. Adding both gives better results.",
      done: hasExperience(profile),
      doneNote: addedProfile(profile),
      actions: [
        ["Upload resume", "#resume"],
        ["Add LinkedIn", "#linkedin"],
      ],
    },
    {
      title: "Check your details",
      note: "Parakh drafts them, you correct them.",
      done: Boolean(details),
      actions: [["Check details", "#details"]],
    },
    {
      title: "Set your preferences",
      note: "Skills, locations, notice period.",
      done: Boolean(
        profile &&
        (profile.skills.length || prefs.locations.length || prefs.workModes.length || prefs.noticePeriodDays !== null),
      ),
      actions: [["Set preferences", "#preferences"]],
    },
    { title: "Review your first job", note: "Open a job page and click the Parakh icon.", done: reviewed, actions: [] },
  ];
  return { steps, done: steps.filter((step) => step.done).length, next: steps.findIndex((step) => !step.done) };
}

function addedProfile(profile) {
  if (profile?.resumeText && profile.linkedinText) return "Resume and LinkedIn added.";
  if (profile?.resumeText) return "Resume added. Adding LinkedIn too gives better results.";
  return "LinkedIn added. Adding your resume too gives better results.";
}
