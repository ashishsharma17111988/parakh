// The + and × buttons on a skill: the person says whether they have it.

import { addSkill, removeSkill } from "../tools/profile.js";

export const MAX_SKILL_CHARS = 60;

export function createSetSkill({ storage }) {
  return async function setSkill({ skill, have }) {
    const name = typeof skill === "string" ? skill.trim() : "";
    if (!name || name.length > MAX_SKILL_CHARS) return { ok: false, error: "That is not a skill name." };
    await (have === true ? addSkill : removeSkill)(storage, name);
    return { ok: true };
  };
}
