// The saved profile: resume text, skills and job preferences. It is written by
// the settings page and sent to the server with each review.

import { skillNames } from "./skill-names.js";

export const PROFILE_KEY = "profile";
export const MAX_RESUME_CHARS = 20000;
export const MAX_LINKEDIN_CHARS = 20000;

const clean = (list) =>
  Array.isArray(list)
    ? [
        ...new Set(
          list
            .filter((item) => typeof item === "string")
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      ]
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

// Skills alone say too little to rate a job against.
export const hasExperience = (profile) => Boolean(profile?.resumeText || profile?.linkedinText);

export async function readProfile(storage) {
  return normalizeProfile(await storage.get(PROFILE_KEY));
}

export async function addSkills(storage, names) {
  await storage.update(PROFILE_KEY, (current) => {
    const skills = clean(current?.skills);
    const known = new Set(skills.map((own) => own.toLowerCase()));
    for (const name of clean(names).flatMap(skillNames)) {
      if (!known.has(name.toLowerCase())) skills.push(name);
      known.add(name.toLowerCase());
    }
    return { ...(current ?? {}), skills };
  });
}

export const addSkill = (storage, skill) => addSkills(storage, [skill]);

export async function removeSkill(storage, skill) {
  await storage.update(PROFILE_KEY, (current) => ({
    ...(current ?? {}),
    skills: clean(current?.skills).filter((own) => own.toLowerCase() !== skill.toLowerCase()),
  }));
}

// The text skills are picked from. A change here is what calls for another look.
export const experienceText = (profile) => `${profile?.resumeText ?? ""}\n${profile?.linkedinText ?? ""}`.trim();
