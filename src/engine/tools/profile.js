// The profile as the tools see it. The extension's own reader already tidies it,
// so only what the model must not see is taken out here.

import { normalizeProfile } from "../../tools/profile.js";

export const MAX_RESUME_CHARS = 20_000;
export const NEEDS_RESUME = "Save your resume first.";
export const NO_PROFILE_ERROR =
  "No resume is saved yet. Ask the user to open Parakh settings and add their resume, then try again.";

// The LinkedIn address stays in the browser.
export function engineProfile(raw) {
  const profile = normalizeProfile(raw);
  if (profile === null) return null;
  const { resumeText, linkedinText, skills, preferences } = profile;
  return { resumeText, linkedinText, skills, preferences };
}

// Everything the person wrote about themselves, which facts are checked against.
export const profileText = (profile) => `${profile.resumeText}\n${profile.linkedinText}`;
