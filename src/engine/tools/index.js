// One run's tools and what they learn. A new set is made per review, so nothing
// leaks between reviews.

import { checkDealbreakersTool } from "./dealbreakers.js";
import { calculateExperienceTool } from "./experience.js";
import { getJobPageTool } from "./job-page.js";
import { matchSkillsTool } from "./match-skills.js";
import { getMyProfileTool } from "./my-profile.js";

// Later tools read this to check the model, for example match_skills checks
// quotes against the page text that get_job_page stored.
export const newRunState = () => ({ pageText: null, experienceYears: null, match: null });

export const createTools = ({ page, profile, now, state }) => [
  getJobPageTool(page, state),
  getMyProfileTool(profile),
  matchSkillsTool(profile, state, page.spotted ?? []),
  checkDealbreakersTool(profile, state),
  calculateExperienceTool(now, state),
];
