// Draws the "Your details" form. The rules live in tools/details.js.

import { FIELDS, QUESTIONS, sourceOf } from "../tools/details.js";
import { el, withChildren } from "../ui/dom.js";

function row({ group, name, label, value, tag, area }) {
  const id = `details-${group}-${name.replace(/\W+/g, "-")}`;
  const input = el(area ? "textarea" : "input", "", { id, "data-group": group, "data-name": name });
  if (area) input.rows = 3;
  input.value = value;
  const field = withChildren(el("div", "", { class: "grow" }), el("label", label, { for: id }), input);
  return withChildren(el("li"), field, ...(tag ? [el("span", tag, { class: "tag good" })] : []));
}

export function renderDetails(host, values, profile) {
  const fields = Object.entries(FIELDS).map(([name, label]) => {
    const value = values.details[name] ?? "";
    return row({ group: "details", name, label, value, tag: sourceOf(value, profile) });
  });
  const answers = QUESTIONS.map((question) =>
    row({ group: "answers", name: question, label: question, value: values.answers[question] ?? "", area: true }),
  );
  host.replaceChildren(
    el("p", "Your details", { class: "group" }),
    withChildren(el("ul", "", { class: "fields" }), ...fields),
    withChildren(el("p", "Standard answers ", { class: "group" }), el("span", "Drafted by AI", { class: "tag brand" })),
    el(
      "p",
      "The AI model wrote these from your resume and LinkedIn profile. They can be wrong. Edit them before you approve.",
      { class: "note" },
    ),
    withChildren(el("ul", "", { class: "fields" }), ...answers),
  );
}

export function readDetailsForm(host) {
  const values = { details: {}, answers: {} };
  for (const input of host.querySelectorAll("[data-group]"))
    values[input.dataset.group][input.dataset.name] = input.value;
  return values;
}
