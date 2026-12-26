// The skills on a card: tags with + to add and × to remove, and the i button
// that explains them.

import { el, withChildren } from "../ui/dom.js";

function action(mark, name, run) {
  const button = el("button", mark, { class: "plus", type: "button", "aria-label": name });
  button.addEventListener("click", run);
  return button;
}

// `missing` is what the review found. `inferred` marks, in yellow, a skill the
// AI thinks the profile already shows.
export function skillTag({ skill, label = skill, missing = false, inferred = false }, actions) {
  const added = actions.has(skill);
  const tag = (text, tone, button) =>
    withChildren(el("li", text, { class: `tag ${tone}` }), ...(button ? [button] : []));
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
  const add = el("button", "Add", { class: "primary", type: "button" });
  add.addEventListener("click", actions.confirm);
  const cancel = el("button", "Cancel", { type: "button" });
  cancel.addEventListener("click", actions.cancel);
  const dialog = withChildren(
    el("dialog", "", { class: "confirm", "aria-labelledby": "confirm-h" }),
    el("p", `Add ${skill} to your skills?`, { class: "job", id: "confirm-h" }),
    el("p", "It is saved to your skills in Parakh and counts from your next review. Only add skills you have."),
    withChildren(el("div", "", { class: "why-buttons" }), add, cancel),
    el("p", "You will see this once. Next time + adds it straight away.", { class: "note" }),
  );
  dialog.addEventListener("cancel", actions.cancel); // Esc
  // It can only open once the card has been put on the page.
  Promise.resolve().then(() => dialog.isConnected && dialog.showModal());
  return dialog;
}

function whyPanel(inferred, actions) {
  const open = inferred.filter((item) => !actions.has(item.skill));
  const yellow =
    open.length === 0
      ? []
      : [
          el("p", "Yellow: likely yours, but not in your skills yet.", { class: "fair" }),
          ...open.map((item) => el("p", `${item.skill}, from your ${item.relatedTo} work`)),
        ];
  return withChildren(
    el("div", "", { class: "why" }),
    ...yellow,
    el("p", "+ adds a skill to your skills in Parakh. It counts from your next review. Only add skills you have."),
    el("p", "\u00d7 removes a skill that is not in your resume or LinkedIn profile."),
  );
}

// A heading with its i button, the tags, and whichever explanation is open.
export function skillSection(title, tags, inferred, actions) {
  const info = el("button", "i", {
    class: "info",
    type: "button",
    "aria-label": "About these skills",
    "aria-expanded": String(actions.whyOpen()),
  });
  info.addEventListener("click", actions.toggleWhy);
  const parts = [
    withChildren(el("h3", title, { class: "group" }), info),
    withChildren(el("ul", "", { class: "tags" }), ...tags),
  ];
  if (actions.pending()) parts.push(confirmDialog(actions.pending(), actions));
  else if (actions.whyOpen()) parts.push(whyPanel(inferred, actions));
  return parts;
}
