// The + button on a missing skill: the person says they have it.

import { addSkill } from "../tools/profile.js";

export const MAX_SKILL_CHARS = 60;

export function createAddSkill({ storage }) {
  return async function add({ skill }) {
    const name = typeof skill === "string" ? skill.trim() : "";
    if (!name || name.length > MAX_SKILL_CHARS) return { ok: false, error: "That is not a skill name." };
    await addSkill(storage, name);
    return { ok: true };
  };
}
