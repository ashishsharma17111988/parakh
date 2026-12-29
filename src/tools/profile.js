// The saved profile: resume text, skills and job preferences. It is written by
// the settings page and sent to the server with each review.

import { mergeSkills, separateSkill } from "./skill-merge.js";
import { skillNames } from "./skill-names.js";

export const PROFILE_KEY = "profile";
export const SKILL_MERGES_KEY = "skillMerges"; // { also: { skill: [names] }, apart: [names] }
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

export async function readMerges(storage) {
  const { also = {}, apart = [] } = (await storage.get(SKILL_MERGES_KEY)) ?? {};
  return { also, apart };
}

// Changes the skills and the names folded into them together. Returns how many
// names were folded away.
async function changeSkills(storage, change) {
  const before = await readMerges(storage);
  let next;
  await storage.update(PROFILE_KEY, (current) => {
    next = change({ ...before, skills: clean(current?.skills) });
    return { ...(current ?? {}), skills: next.skills };
  });
  // An unchanged write would still redraw the settings page.
  const kept = { also: next.also, apart: next.apart };
  if (JSON.stringify(kept) !== JSON.stringify(before)) await storage.set(SKILL_MERGES_KEY, kept);
  return next.merged ?? 0;
}

export async function addSkills(storage, names) {
  const added = clean(names).flatMap(skillNames);
  return changeSkills(storage, (now) => mergeSkills({ ...now, skills: [...now.skills, ...added] }));
}

export const addSkill = (storage, skill) => addSkills(storage, [skill]);

// Folds names saved before this was done. Writes only when something changes,
// since a write redraws the page that asked.
export async function tidySkills(storage) {
  const skills = clean((await storage.get(PROFILE_KEY))?.skills);
  const { merged } = mergeSkills({ ...(await readMerges(storage)), skills });
  return merged ? addSkills(storage, []) : 0;
}

export const keepSeparate = (storage, skill) => changeSkills(storage, (now) => separateSkill(now, skill));

export async function removeSkill(storage, skill) {
  const gone = (own) => own.toLowerCase() === skill.toLowerCase();
  await changeSkills(storage, ({ skills, also, apart }) => ({
    skills: skills.filter((own) => !gone(own)),
    also: Object.fromEntries(Object.entries(also).filter(([owner]) => !gone(owner))),
    apart,
  }));
}

// The text skills are picked from. A change here is what calls for another look.
export const experienceText = (profile) => `${profile?.resumeText ?? ""}\n${profile?.linkedinText ?? ""}`.trim();
