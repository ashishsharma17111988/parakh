// Skill names differ between a job post and a resume ("JS", "JavaScript").
// "go" and ".net" have no other names here, since they collide with common words.

import { ALIAS_GROUPS } from "../../tools/quick-check.js";
import { textNorm } from "./text.js";

const squash = (name) =>
  String(name)
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, "");
const GROUP_BY_KEY = new Map(ALIAS_GROUPS.flatMap((group) => group.map((name) => [squash(name), group])));

// The stable key, the name to show, and every name for the skill.
export function canonicalSkill(name) {
  const group = GROUP_BY_KEY.get(squash(name));
  if (group) return { key: squash(group[0]), label: group[0], forms: group };
  const label = String(name).trim();
  return { key: squash(label), label, forms: [label] };
}

export const skillForms = (name) => canonicalSkill(name).forms.map(textNorm);

// Very short forms such as "js" are skipped: they appear inside other words.
export const searchableForms = (name) => skillForms(name).filter((form) => form.length >= 3 || /[+#]/.test(form));
