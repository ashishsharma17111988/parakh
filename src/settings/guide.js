// The "Get started" list on the settings page: what a new person does, in
// order, and which of it is done. Worked out from what is saved, so it ticks
// itself off and never needs its own progress record.

import { SERVICES } from "../tools/model-choice.js";
import { hasExperience } from "../tools/profile.js";

export const GUIDE_HIDDEN_KEY = "guideHidden"; // a plain yes or no, nothing personal

// Where the details are being gathered from, in the person's words.
export function sourceName(profile) {
  if (profile?.resumeText && profile.linkedinText) return "your resume and LinkedIn profile";
  return profile?.resumeText ? "your resume" : "your LinkedIn profile";
}

export function guideSteps({ profile, choice, details, reviewed, gathering = false }) {
  const prefs = profile?.preferences;
  const experience = hasExperience(profile);
  const chosen = Boolean(
    prefs && (prefs.locations.length || prefs.workModes.length || prefs.noticePeriodDays !== null),
  );
  const steps = [
    {
      title: "Choose your AI model",
      note: "Parakh uses it to review jobs and draft your details.",
      done: Boolean(choice),
      doneNote: choice ? SERVICES[choice.provider].label : "",
      actions: [["Choose model", "#model"]],
      links: choice ? [["Change", "#model"]] : [],
    },
    {
      title: "Add your resume or LinkedIn profile",
      note: "One is needed. Adding both gives better results.",
      done: experience,
      doneNote: addedProfile(profile),
      // To see what was added and add what is missing, even once ticked.
      offered: experience,
      actions: profileActions(profile),
    },
    detailsStep({ profile, details, gathering }),
    {
      title: "Set your preferences",
      note: "Skills, locations, notice period.",
      // Skills do not count: saving a resume fills them in without the person.
      done: chosen,
      actions: [["Set preferences", "#preferences"]],
      links: chosen || profile?.skills.length ? [["View or change", "#preferences"]] : [],
    },
    { title: "Review your first job", note: "Open a job page and click the Parakh icon.", done: reviewed, actions: [] },
  ];
  return { steps, done: steps.filter((step) => step.done).length, next: steps.findIndex((step) => !step.done) };
}

function detailsStep({ profile, details, gathering }) {
  const busy = gathering && !details;
  return {
    title: "Check your details",
    note: busy ? `Gathering your details from ${sourceName(profile)}` : "Parakh drafts them, you correct them.",
    done: Boolean(details),
    busy,
    // Offered as soon as there is something to draft them from.
    offered: hasExperience(profile) && !details && !busy,
    actions: busy ? [] : [["Check details", "#details"]],
    links: details ? [["View or edit details", "#details"]] : [],
  };
}

function profileActions(profile) {
  const view = [
    profile?.resumeText && ["View resume", "#resume"],
    profile?.linkedinText && ["View LinkedIn", "#linkedin"],
  ];
  const add = [
    !profile?.resumeText && ["Upload resume", "#resume"],
    !profile?.linkedinText && ["Add LinkedIn", "#linkedin"],
  ];
  return [...view, ...add].filter(Boolean);
}

function addedProfile(profile) {
  if (profile?.resumeText && profile.linkedinText) return "Resume and LinkedIn added.";
  if (profile?.resumeText) return "Resume added. Adding LinkedIn too gives better results.";
  return "LinkedIn added. Adding your resume too gives better results.";
}
