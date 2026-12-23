// The saved profile: resume text, skills and job preferences. It is written by
// the settings page and read by the tools through readProfile().

export const PROFILE_KEY = "profile";
export const MAX_RESUME_CHARS = 20000;
export const MAX_LINKEDIN_CHARS = 20000;

const clean = (list) =>
  Array.isArray(list)
    ? [...new Set(list.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean))]
    : [];

export function normalizeProfile(raw) {
  if (raw === null || typeof raw !== "object") return null;
  const resumeText = typeof raw.resumeText === "string" ? raw.resumeText.trim() : "";
  const linkedinText = typeof raw.linkedinText === "string" ? raw.linkedinText.trim().slice(0, MAX_LINKEDIN_CHARS) : "";
  const linkedinUrl = typeof raw.linkedinUrl === "string" ? raw.linkedinUrl.trim() : "";
  const skills = clean(raw.skills);
  if (resumeText === "" && linkedinText === "" && skills.length === 0) return null;

  const prefs = raw.preferences ?? {};
  const notice = prefs.noticePeriodDays;
  return {
    resumeText,
    linkedinText,
    linkedinUrl,
    skills,
    preferences: {
      locations: clean(prefs.locations),
      workModes: clean(prefs.workModes).map((mode) => mode.toLowerCase()),
      noticePeriodDays: Number.isInteger(notice) && notice >= 0 ? notice : null,
    },
  };
}

export async function readProfile(storage) {
  return normalizeProfile(await storage.get(PROFILE_KEY));
}

export const NO_PROFILE_ERROR =
  "No resume is saved yet. Ask the user to open Parakh settings and add their resume, then try again.";
