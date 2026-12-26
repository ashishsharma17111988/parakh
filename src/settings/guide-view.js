// Draws the "Get started" list. The next step shows its buttons, and so does a
// step offered early, so the card stays short.

import { dots, el, withChildren } from "../ui/dom.js";

// A step being worked on, or the next one, stands out.
const stateOf = (step, index, next) => {
  if (step.done) return "done";
  return index === next || step.busy ? "now" : "todo";
};

// Buttons on the next step and on one offered early. A finished step has links.
function ways(step, state) {
  if (state !== "now" && step.links?.length > 0)
    return step.links.map(([label, href]) => el("a", label, { href, class: "guide-link" }));
  if (state !== "now" && !step.offered) return [];
  return step.actions.map(([label, href], position) =>
    el("a", label, { href, class: position === 0 && state === "now" ? "button primary" : "button" }),
  );
}

export function renderGuide(root, { steps, done, next }) {
  const items = steps.map((step, index) => {
    const state = stateOf(step, index, next);
    const note = el("span", (step.done && step.doneNote) || step.note, { class: "note" });
    if (step.busy) note.append(" ", dots());
    const body = withChildren(el("div"), el("strong", step.title), note);
    const links = ways(step, state);
    if (links.length > 0) body.append(withChildren(el("p", "", { class: "guide-actions" }), ...links));
    const mark = el("b", step.done ? "\u2713" : String(index + 1), { class: "mark", "aria-hidden": "true" });
    const item = withChildren(el("li", "", { class: state }), mark, body);
    if (step.done) item.append(el("span", "Done", { class: "sr-only" }));
    return item;
  });
  root.querySelector("ol").replaceChildren(...items);
  root.querySelector("h2 span").textContent = `${done} of ${steps.length} done`;
}
