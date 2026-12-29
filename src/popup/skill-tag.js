// The skills on a card: tags with + to add and × to remove, and the i button
// that explains them.

import { aliasNote } from "../tools/skill-merge.js";
import { button, closeOnEscape, el, withChildren } from "../ui/dom.js";

function action(mark, name, run) {
  return button(mark, run, { class: "plus", "aria-label": name });
}

// The i on a tag whose job names it another way, and the line it opens.
function saidAs(skill, text) {
  const line = el("p", text, { class: "said", hidden: "" });
  const info = button("i", () => (line.hidden = !line.hidden), {
    class: "info",
    "aria-label": `How the job names ${skill}`,
  });
  return { info, line };
}

// `missing` is what the review found. `inferred` marks, in yellow, a skill the
// AI thinks the profile already shows. A tag with an i carries its line as `said`.
export function skillTag({ skill, label = skill, missing = false, inferred = false, askedAs }, actions) {
  const added = actions.has(skill);
  const said = aliasNote(askedAs, actions.ownName(skill));
  const tag = (text, tone, control) => {
    const how = said ? saidAs(skill, said) : null;
    const item = withChildren(el("li", text, { class: `tag ${tone}` }), ...[how?.info, control].filter(Boolean));
    item.said = how?.line;
    return item;
  };
  if (added || (!missing && !actions.removed(skill))) {
    const remove = actions.removable(skill)
      ? action("\u00d7", `Remove ${skill} from my skills`, () => actions.remove(skill))
      : null;
    return tag(missing ? `\u2713 ${label}` : label, "good", remove);
  }
  const add = action("+", `Add ${skill} to my skills`, () => actions.add(skill));
  return tag(label, inferred ? "fair" : "low", add);
}

// Asked once, the first time + is pressed. A pop-up, because the tags can be
// long enough to push anything below them out of sight.
function confirmDialog(skill, actions) {
  const add = button("Add", actions.confirm, { class: "primary" });
  const cancel = button("Cancel", actions.cancel);
  const dialog = withChildren(
    el("dialog", "", { class: "confirm", "aria-labelledby": "confirm-h" }),
    el("p", `Add ${skill} to your skills?`, { class: "job", id: "confirm-h" }),
    el("p", "It is saved to your skills in Parakh and counts toward the score. Only add skills you have."),
    withChildren(el("div", "", { class: "why-buttons" }), add, cancel),
    el("p", "You will see this once. Next time + adds it straight away.", { class: "note" }),
  );
  dialog.addEventListener("cancel", actions.cancel);
  // It can only open once the card has been put on the page.
  Promise.resolve().then(() => dialog.isConnected && dialog.showModal());
  return dialog;
}

// What the i button says. It floats over the card while the button is hovered
// or focused, so the list below never moves.
function skillTip(inferred, actions) {
  const open = inferred.filter((item) => !actions.has(item.skill));
  const yellow =
    open.length === 0
      ? []
      : [
          el("p", "Yellow: likely yours, but not in your skills yet.", { class: "fair" }),
          ...open.map((item) => el("p", `${item.skill}, from your ${item.relatedTo} work`)),
        ];
  return withChildren(
    el("div", "", { class: "tip", role: "tooltip", id: "skills-tip" }),
    ...yellow,
    el("p", "+ adds a skill to your skills in Parakh and counts it toward the score. Only add skills you have."),
    el("p", "\u00d7 removes a skill that is not in your resume or LinkedIn profile."),
  );
}

export const saidLines = (tags) => tags.map((tag) => tag.said).filter(Boolean);

export function skillSection(title, tags, inferred, actions) {
  const info = el("button", "i", {
    class: "info",
    type: "button",
    "aria-label": "About these skills",
    "aria-describedby": "skills-tip",
  });
  closeOnEscape(info);
  const head = withChildren(el("h3", title, { class: "group" }), info);
  const parts = [
    withChildren(el("div", "", { class: "tip-host" }), head, skillTip(inferred, actions)),
    withChildren(el("ul", "", { class: "tags" }), ...tags),
    ...saidLines(tags),
  ];
  if (actions.pending()) parts.push(confirmDialog(actions.pending(), actions));
  return parts;
}
