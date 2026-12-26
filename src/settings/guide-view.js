// Draws the "Get started" list. The next step shows its buttons, and so does a
// step offered early, so the card stays short.

import { el, withChildren } from "../ui/dom.js";

export function renderGuide(root, { steps, done, next }) {
  const items = steps.map((step, index) => {
    const state = step.done ? "done" : index === next ? "now" : "todo";
    const body = withChildren(
      el("div"),
      el("strong", step.title),
      el("span", (step.done && step.doneNote) || step.note, { class: "note" }),
    );
    if ((state === "now" || step.offered) && step.actions.length > 0)
      body.append(
        withChildren(
          el("p", "", { class: "guide-actions" }),
          ...step.actions.map(([label, href], position) =>
            el("a", label, { href, class: position === 0 && state === "now" ? "button primary" : "button" }),
          ),
        ),
      );
    const mark = el("b", step.done ? "\u2713" : String(index + 1), { class: "mark", "aria-hidden": "true" });
    const item = withChildren(el("li", "", { class: state }), mark, body);
    if (step.done) item.append(el("span", "Done", { class: "sr-only" }));
    return item;
  });
  root.querySelector("ol").replaceChildren(...items);
  root.querySelector("h2 span").textContent = `${done} of ${steps.length} done`;
}
