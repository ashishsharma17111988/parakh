// Turns the settings form into a saved profile and back. Pure functions, so
// every rule about what is accepted is covered by unit tests.

import { MAX_LINKEDIN_CHARS, MAX_RESUME_CHARS } from "../tools/profile.js";
import { skillNames } from "../tools/skill-names.js";

export const WORK_MODES = ["remote", "hybrid", "onsite"];
export const MAX_NOTICE_DAYS = 365;

export function splitList(text) {
  return [
    ...new Set(
      String(text ?? "")
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

// Only a public profile address on linkedin.com, https, with /in/ in the path.
export function parseLinkedInUrl(raw) {
  try {
    const url = new URL(String(raw).trim());
    const host = url.hostname.toLowerCase();
    const onLinkedIn = host === "linkedin.com" || host.endsWith(".linkedin.com");
    if (url.protocol !== "https:" || !onLinkedIn || !/^\/in\/[^/]+/.test(url.pathname)) return null;
    return `https://www.linkedin.com${url.pathname.replace(/\/+$/, "")}/`;
  } catch {
    return null;
  }
}

export function formToProfile(form) {
  const errors = [];
  const resumeText = String(form.resumeText ?? "").trim();
  const linkedinText = String(form.linkedinText ?? "").trim();
  if (resumeText.length > MAX_RESUME_CHARS)
    errors.push(`Resume text is longer than ${MAX_RESUME_CHARS} characters. Shorten it to the last 10 or so years.`);
  if (linkedinText.length > MAX_LINKEDIN_CHARS)
    errors.push(`LinkedIn text is longer than ${MAX_LINKEDIN_CHARS} characters. Keep the main sections.`);

  let linkedinUrl = "";
  if (String(form.linkedinUrl ?? "").trim() !== "") {
    linkedinUrl = parseLinkedInUrl(form.linkedinUrl) ?? "";
    if (!linkedinUrl) errors.push("The LinkedIn address should look like https://www.linkedin.com/in/your-name");
  }

  let noticePeriodDays = null;
  const notice = String(form.noticeDays ?? "").trim();
  if (notice !== "") {
    const days = Number(notice);
    if (!Number.isInteger(days) || days < 0 || days > MAX_NOTICE_DAYS)
      errors.push(`Notice period must be a whole number of days from 0 to ${MAX_NOTICE_DAYS}.`);
    else noticePeriodDays = days;
  }

  if (resumeText === "" && linkedinText === "" && splitList(form.skills).length === 0) {
    errors.push("Add your resume (upload or paste), your LinkedIn text, or at least a skills list.");
  }
  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    profile: {
      resumeText,
      linkedinText,
      linkedinUrl,
      skills: skillNames(form.skills),
      preferences: {
        locations: splitList(form.locations),
        workModes: (form.workModes ?? []).filter((mode) => WORK_MODES.includes(mode)),
        noticePeriodDays,
      },
    },
  };
}

export function profileToForm(profile) {
  const p = profile ?? {};
  const prefs = p.preferences ?? {};
  return {
    resumeText: p.resumeText ?? "",
    linkedinText: p.linkedinText ?? "",
    linkedinUrl: p.linkedinUrl ?? "",
    skills: (p.skills ?? []).join(", "),
    locations: (prefs.locations ?? []).join(", "),
    workModes: prefs.workModes ?? [],
    noticeDays:
      prefs.noticePeriodDays === null || prefs.noticePeriodDays === undefined ? "" : String(prefs.noticePeriodDays),
  };
}
