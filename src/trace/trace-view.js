// Draws the steps of a run record: every model call, tool call and tool result.

import { el, withChildren } from "../ui/dom.js";

function modelStep({ step, sent, text, asked }) {
  const decision = asked.length > 0 ? `Asked for ${asked.join(", ")}` : "Wrote the answer";
  const item = withChildren(
    el("li"),
    el("p", `Model call ${step}`, { class: "what" }),
    el("p", `${decision}. ${sent} messages of history sent.`, { class: "note" }),
  );
  if (text) item.append(el("p", text, { class: "said" }));
  return item;
}

const TOOL_TONE = { ok: "good", error: "bad" };

function toolStep({ name, status, summary, input, output }) {
  const details = withChildren(
    el("details"),
    el("summary", "Input and result"),
    el("pre", input),
    ...(output ? [el("pre", output)] : []),
  );
  return withChildren(
    el("li"),
    withChildren(el("p", "Tool ", { class: "what" }), el("code", name)),
    el("p", summary, { class: TOOL_TONE[status] ?? "note" }),
    details,
  );
}

const drawn = new WeakMap(); // row element to the step it shows

// Rows that did not change are kept, so an opened row stays open while new ones arrive.
export function renderSteps(list, steps) {
  steps.forEach((step, index) => {
    const mark = JSON.stringify(step);
    const old = list.children[index];
    if (old && drawn.get(old) === mark) return;
    const item = step.kind === "model" ? modelStep(step) : toolStep(step);
    drawn.set(item, mark);
    if (old) old.replaceWith(item);
    else list.append(item);
  });
  while (list.children.length > steps.length) list.lastElementChild.remove();
}
