// Draws the saved form answers. The rules live in tools/answer-bank.js.

import { el, withChildren } from "../ui/dom.js";

function row({ question, value, page }, index) {
  const id = `answer-${index}`;
  const input = el("textarea", "", { id, rows: "1" });
  input.value = value;
  const remove = el("button", "Delete", {
    type: "button",
    class: "link",
    "aria-label": `Delete the answer to ${question}`,
  });
  const label = el("label", question, { for: id });
  const field = withChildren(el("div", "", { class: "grow" }), label, input);
  if (page) field.append(el("p", `Only for ${new URL(page).hostname}`, { class: "note" }));
  const item = withChildren(el("li", "", { "data-question": question, "data-site": page }), field, remove);
  remove.addEventListener("click", () => item.remove()); // kept until Save answers
  return item;
}

export const renderAnswers = (host, saved) => host.replaceChildren(...saved.map(row));

export const readAnswersForm = (host) =>
  [...host.querySelectorAll("li")].map((item) => ({
    question: item.dataset.question,
    page: item.dataset.site,
    value: item.querySelector("textarea").value,
  }));
