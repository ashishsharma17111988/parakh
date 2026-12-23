import { MAX_LINKEDIN_CHARS, MAX_RESUME_CHARS, NO_PROFILE_ERROR, readProfile } from "./profile.js";

export const descriptor = {
  name: "get_my_profile",
  description:
    "Read the user's saved resume text, LinkedIn profile text (if they saved it), skills list and job preferences (locations, work modes, notice period). Call this to know what the user can do. It takes no arguments.",
  parameters: { type: "object", properties: {}, additionalProperties: false },
};

export function createGetMyProfileTool({ storage }) {
  return {
    descriptor,
    async run() {
      const profile = await readProfile(storage);
      if (!profile) return { ok: false, error: NO_PROFILE_ERROR };
      const truncated = profile.resumeText.length > MAX_RESUME_CHARS;
      return {
        ok: true,
        data: {
          resumeText: truncated ? profile.resumeText.slice(0, MAX_RESUME_CHARS) : profile.resumeText,
          resumeTruncated: truncated,
          linkedinText: profile.linkedinText.slice(0, MAX_LINKEDIN_CHARS),
          skills: profile.skills,
          preferences: profile.preferences,
        },
      };
    },
  };
}
