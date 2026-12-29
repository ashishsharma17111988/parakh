import { el, withChildren } from "../ui/dom.js";

let rows = 0;

function row({ question, value, page, also = [], apart }) {
  const id = `answer-${rows++}`;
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
  if (apart) item.dataset.apart = "true";
  if (also.length) {
    item.dataset.also = JSON.stringify(also);
    const split = el("button", "Keep separate", { type: "button", "aria-label": `Keep ${question} separate` });
    const line = el("p", `Also answers: ${also.join(", ")}`, { class: "note also-line" });
    // Like Delete, it lasts once the answers are saved.
    split.addEventListener("click", () => {
      const each = [question, ...also].map((one) => row({ question: one, value: input.value, page, apart: true }));
      item.replaceWith(...each);
    });
    field.append(withChildren(line, split));
  }
  remove.addEventListener("click", () => item.remove()); // kept until Save answers
  return item;
}

export const renderAnswers = (host, saved) => host.replaceChildren(...saved.map(row));

export const readAnswersForm = (host) =>
  [...host.querySelectorAll("li")].map((item) => ({
    question: item.dataset.question,
    page: item.dataset.site,
    value: item.querySelector("textarea").value,
    also: JSON.parse(item.dataset.also ?? "[]"),
    apart: item.dataset.apart === "true",
  }));
