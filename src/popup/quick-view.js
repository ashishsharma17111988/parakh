// Draws the free check, with the button that asks for the AI review.

import { el, withChildren } from "../ui/dom.js";
import { skillSection, skillTag } from "./skill-tag.js";

function group(title, items) {
  if (items.length === 0) return [];
  const tags = items.map(({ text, tone }) => el("li", text, { class: `tag ${tone}` }));
  return [el("h3", title, { class: "group" }), withChildren(el("ul", "", { class: "tags" }), ...tags)];
}

function skillGroups({ found, missing }, actions) {
  const have = found.map((skill) => skillTag({ skill }, actions));
  const lack = missing.map((skill) => skillTag({ skill, missing: true }, actions));
  const mine =
    have.length === 0
      ? []
      : [
          el("h3", "Your skills in this posting", { class: "group" }),
          withChildren(el("ul", "", { class: "tags" }), ...have),
        ];
  if (lack.length === 0) return mine;
  return [...mine, ...skillSection("Not seen in your profile", lack, [], actions)];
}

export function renderQuick(host, check, onReview, actions) {
  const review = el("button", "Review with AI", { class: "primary", type: "button" });
  review.addEventListener("click", () => onReview(review));
  host.replaceChildren(
    el("span", "Quick check · free", { class: "tag brand" }),
    el("h2", check.verdict),
    el("p", check.title ?? "", { class: "note" }),
    ...skillGroups(check, actions),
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
