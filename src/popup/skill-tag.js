// A skill the job asks for and the profile does not show, with + to add it.

import { el, withChildren } from "../ui/dom.js";

// `inferred` marks, in yellow, a skill the AI thinks the profile already shows.
export function missingTag(skill, label, { has, add }, { inferred = false } = {}) {
  if (has(skill)) return el("li", `\u2713 ${label}`, { class: "tag good" });
  const plus = el("button", "+", { class: "plus", type: "button", "aria-label": `Add ${skill} to my skills` });
  plus.addEventListener("click", () => add(skill));
  return withChildren(el("li", label, { class: `tag ${inferred ? "fair" : "low"}` }), plus);
}

export const plusNote = () =>
  el("p", "+ adds the skill to your skills in Parakh. Press it only for skills you really have.", { class: "note" });
