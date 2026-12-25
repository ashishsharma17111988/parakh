// Draws the free check, with the button that asks for the AI review.

import { el, withChildren } from "../ui/dom.js";
import { missingTag, plusNote } from "./skill-tag.js";

function group(title, items) {
  if (items.length === 0) return [];
  const tags = items.map(({ text, tone }) => el("li", text, { class: `tag ${tone}` }));
  return [el("h3", title, { class: "group" }), withChildren(el("ul", "", { class: "tags" }), ...tags)];
}

const tagged = (skills, tone) => skills.map((text) => ({ text, tone }));

function missingGroup(skills, actions) {
  if (skills.length === 0) return [];
  const tags = skills.map((skill) => missingTag(skill, skill, actions));
  return [
    el("h3", "Not seen in your profile", { class: "group" }),
    withChildren(el("ul", "", { class: "tags" }), ...tags),
    plusNote(),
  ];
}

export function renderQuick(host, check, onReview, actions) {
  const review = el("button", "Review with AI", { class: "primary", type: "button" });
  review.addEventListener("click", () => onReview(review));
  host.replaceChildren(
    el("span", "Quick check · free", { class: "tag brand" }),
    el("h2", check.verdict),
    el("p", check.title ?? "", { class: "note" }),
    ...group("Your skills in this posting", tagged(check.found, "good")),
    ...missingGroup(check.missing, actions),
    ...group("Requirements spotted", check.requirements),
    withChildren(
      el("div", "", { class: "deeper" }),
      review,
      el(
        "p",
        "Checked on your computer. An AI review sends the posting and your profile to your model and gives a score.",
        { class: "note" },
      ),
    ),
  );
}
