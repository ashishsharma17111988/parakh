// "Improve your resume": for each missing skill, the user can say what they did
// with it and get a draft line. Nothing here changes the score or the resume.

import { MAX_DONE_CHARS } from "../background/suggest-line.js";
import { el, withChildren } from "../ui/dom.js";

function draftArea(skill, index, send) {
  const id = `done-${index}`;
  const input = el("textarea", "", { id, rows: "2", maxlength: String(MAX_DONE_CHARS) });
  const button = el("button", "Draft a resume line", { type: "button" });
  const result = el("div", "", { role: "status" });

  button.addEventListener("click", async () => {
    button.disabled = true;
    result.replaceChildren(el("p", "Drafting...", { class: "note" }));
    const reply = await send({ action: "suggest_line", skill, done: input.value });
    button.disabled = false;
    if (!reply.ok) return result.replaceChildren(el("p", reply.error, { class: "bad" }));

    const { line, place } = reply.data;
    const copy = el("button", "Copy line", { type: "button" });
    copy.addEventListener("click", async () => {
      await navigator.clipboard.writeText(line);
      copy.textContent = "Copied";
    });
    const draft = withChildren(el("p"), el("strong", "If true: "), line);
    result.replaceChildren(withChildren(el("div", "", { class: "draft" }), draft, el("p", place, { class: "note" })), copy);
  });

  return withChildren(el("div"), el("label", "What did you do, and in which job?", { for: id }), input, button, result);
}

function skillBox({ skill, importance }, index, send) {
  const name = importance === "preferred" ? `${skill} (preferred)` : skill;
  const start = el("button", "I have done this", { type: "button", "aria-label": `I have done this: ${skill}` });
  const box = withChildren(el("li", "", { class: "suggestion" }), el("span", name, { class: "chip bad" }), start);
  start.addEventListener("click", () => {
    const area = draftArea(skill, index, send);
    start.replaceWith(area);
    area.querySelector("textarea").focus();
  });
  return box;
}

export function renderSuggestions(host, missing, send) {
  host.hidden = missing.length === 0;
  if (host.hidden) return host.replaceChildren();
  host.replaceChildren(
    el("h2", "Improve your resume"),
    el("p", "Only for things you have really done. Your score does not change until your resume does.", { class: "note" }),
    withChildren(el("ul"), ...missing.map((item, index) => skillBox(item, index, send))),
  );
}
