// One missing skill: what did you do with it, and the line drafted from that.

import { MAX_DONE_CHARS } from "../tools/resume-lines.js";
import { shortDate } from "../ui/dates.js";
import { el, withChildren } from "../ui/dom.js";
import { UNSTATED } from "../tools/rescore.js";

export function skillCard({ skill, importance = "required" }, index, { note, draft, forget, onDrafted }) {
  const id = `done-${index}`;
  const input = el("textarea", "", {
    id,
    rows: "2",
    maxlength: String(MAX_DONE_CHARS),
    placeholder: `For example: how you used ${skill}, and at which company`,
  });
  const button = el("button", "Draft a resume line", { type: "button", class: "primary" });
  const unused = el("button", "I have not used it", { type: "button" });
  const result = el("div", "", { role: "status" });
  const state = el("span", "Line drafted", { class: "tag good", hidden: "" });
  const form = withChildren(
    el("div"),
    el("label", "What did you do with it, and in which job?", { for: id }),
    input,
    withChildren(el("div", "", { class: "actions" }), button, unused),
    result,
  );
  const tone = importance === "preferred" ? "quiet" : "low";
  const weight = importance === UNSTATED ? [] : [el("span", importance, { class: `tag ${tone}` })];
  const title = withChildren(el("div"), el("h2", skill), ...weight);
  const card = withChildren(
    el("section", "", { class: "card", "aria-label": skill }),
    withChildren(el("div", "", { class: "skill-head" }), title, state),
    form,
  );

  if (note) {
    input.value = note.done;
    const remove = el("button", "Delete it", { type: "button", class: "link" });
    const earlier = withChildren(el("p", `You wrote this on ${shortDate(note.savedAt)}. `, { class: "note" }), remove);
    input.before(earlier);
    remove.addEventListener("click", async () => {
      await forget(skill);
      input.value = "";
      earlier.remove();
      input.focus();
    });
  }

  unused.addEventListener("click", () => {
    const back = el("button", "I have used it after all", { type: "button", class: "link" });
    back.addEventListener("click", () => {
      back.replaceWith(form);
      input.focus();
    });
    onDrafted(skill, null);
    state.hidden = true;
    result.replaceChildren();
    form.replaceWith(back);
    back.focus();
  });

  button.addEventListener("click", async () => {
    button.disabled = true;
    result.replaceChildren(el("p", "Drafting...", { class: "note" }));
    const reply = await draft(skill, input.value);
    button.disabled = false;
    if (!reply.ok) return result.replaceChildren(el("p", reply.error, { class: "low" }));

    const { line, place } = reply.data;
    button.textContent = "Draft again";
    state.hidden = false;
    const text = withChildren(el("p"), el("strong", "If true: "), line);
    result.replaceChildren(withChildren(el("div", "", { class: "draft" }), text, el("p", place, { class: "note" })));
    onDrafted(skill, reply.data);
  });

  return card;
}
