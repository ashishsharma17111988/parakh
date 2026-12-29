import { button, el, withChildren } from "../ui/dom.js";
import { saidLines, skillSection, skillTag } from "./skill-tag.js";

function group(title, items) {
  if (items.length === 0) return [];
  const tags = items.map(({ text, tone }) => el("li", text, { class: `tag ${tone}` }));
  return [el("h3", title, { class: "group" }), withChildren(el("ul", "", { class: "tags" }), ...tags)];
}

function skillGroups({ found, missing, askedAs = {} }, actions) {
  const tags = (skills, extra) =>
    skills.map((skill) => skillTag({ skill, askedAs: askedAs[skill], ...extra }, actions));
  const have = tags(found, {});
  const lack = tags(missing, { missing: true });
  const mine =
    have.length === 0
      ? []
      : [
          el("h3", "Your skills in this posting", { class: "group" }),
          withChildren(el("ul", "", { class: "tags" }), ...have),
          ...saidLines(have),
        ];
  if (lack.length === 0) return mine;
  return [...mine, ...skillSection("Not seen in your profile", lack, [], actions)];
}

const HEADING = "The description looks cut off";

// Part of the job stayed closed, so the person is told before trusting the result.
function cutNote(advice, ...buttons) {
  const words = [el("strong", HEADING), el("p", advice)];
  return withChildren(el("div", "", { class: "cut", role: "status" }), ...words, ...buttons);
}

export function renderCutAsk(host, { onOpened, onAsIs }) {
  host.replaceChildren(
    cutNote(
      'Press "See more" on the page first, so the AI reads the whole job.',
      button("I opened it, review now", () => onOpened(), { class: "primary" }),
      button("Review what is there", () => onAsIs()),
    ),
  );
}

export function renderQuick(host, check, { onReview, onAgain }, actions) {
  const review = button("Review with AI", () => onReview(review), { class: "primary" });
  host.replaceChildren(
    el("span", "Quick check · free", { class: "tag brand" }),
    el("h2", check.verdict),
    el("p", check.title ?? "", { class: "note" }),
    ...(check.cut
      ? [cutNote('Press "See more" on the page, then check again for a better result.', button("Check again", onAgain))]
      : []),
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
