import { fail, ok } from "../../tools/result.js";
import { MAX_RESUME_CHARS, NO_PROFILE_ERROR } from "./profile.js";
import { objectSchema } from "./schema.js";
import { clip, longerThan } from "./text.js";

export const getMyProfileTool = (profile) => ({
  name: "get_my_profile",
  description:
    "Read the user's saved resume text, LinkedIn profile text (if they saved it), skills list and job preferences " +
    "(locations, work modes, notice period). Call this to know what the user can do. It takes only the reason.",
  parameters: objectSchema({}),
  run() {
    if (profile === null) return fail(NO_PROFILE_ERROR);
    const resume = profile.resumeText;
    return ok({
      ...profile,
      resumeText: clip(resume, MAX_RESUME_CHARS),
      resumeTruncated: longerThan(resume, MAX_RESUME_CHARS),
    });
  },
});
