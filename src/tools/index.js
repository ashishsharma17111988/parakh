// Builds every tool with the pieces it needs. Each factory takes only what it uses.
import { createCalculateExperienceTool } from "./calculate-experience.js";
import { createCheckDealbreakersTool } from "./check-dealbreakers.js";
import { createGetMyProfileTool } from "./get-my-profile.js";
import { createMatchSkillsTool } from "./match-skills.js";
import { createSaveApplicationTool } from "./save-application.js";

export function createTools(deps) {
  return [
    createGetMyProfileTool(deps),
    createMatchSkillsTool(deps),
    createCheckDealbreakersTool(deps),
    createCalculateExperienceTool(deps),
    createSaveApplicationTool(deps),
  ];
}
