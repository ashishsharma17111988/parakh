import { FIELDS, QUESTIONS, SECTIONS, sourceOf } from "../tools/details.js";
import { button, el, withChildren } from "../ui/dom.js";
import { createCityBox } from "./city-box.js";

function row({ group, name, label, value, tag, area }) {
  const id = `details-${group}-${name.replace(/\W+/g, "-")}`;
  const input = el(area ? "textarea" : "input", "", { id, "data-group": group, "data-name": name });
  if (area) input.rows = 3;
  input.value = value;
  if (group === "answers")
    input.placeholder = "Write a few points of your own, or leave this empty and press Refine with AI.";
  const box = area ? withChildren(el("div", "", { class: "answer" }), input) : input;
  const field = withChildren(el("div", "", { class: "grow" }), el("label", label, { for: id, id: `${id}-label` }), box);
  return withChildren(el("li"), field, ...(tag ? [el("span", tag, { class: "tag good" })] : []));
}

let cards = 0; // so every box has its own id, however many are added

// The City box offers the listed cities, as Preferred locations does.
function suggestCity(item) {
  const input = item.querySelector("input");
  const list = el("ul", "", { id: "city-list", role: "listbox", "aria-label": "Cities" });
  const wrap = el("div", "", { class: "suggest" });
  input.replaceWith(wrap);
  wrap.append(input, list);
  createCityBox({ input, list, pick: (name) => (input.value = name) });
}

// One college or job, closed to its name until opened.
function entryCard(name, { key, one, fields, long = [] }, entry, profile) {
  const card = el("details", "", { class: "entry", "data-section": name });
  const number = cards++;
  const boxes = Object.entries(fields).map(([field, label]) => {
    const id = `${name}-${number}-${field}`;
    const input = el(long.includes(field) ? "textarea" : "input", "", { id, "data-field": field });
    if (long.includes(field)) input.rows = 3;
    input.value = entry[field] ?? "";
    const tag = sourceOf(input.value, profile);
    const title = withChildren(el("div", "", { class: "entry-label" }), el("label", label, { for: id }));
    if (tag) title.append(el("span", tag, { class: "tag good" }));
    return withChildren(el("div"), title, input);
  });
  const remove = button("Remove", () => card.remove(), { class: "link", "aria-label": `Remove this ${one}` });
  return withChildren(card, el("summary", entry[key] || `New ${one}`), ...boxes, remove);
}

function sectionList([name, section], values, profile) {
  const list = el("div");
  list.append(...(values[name] ?? []).map((entry) => entryCard(name, section, entry, profile)));
  if (list.firstElementChild) list.firstElementChild.open = true;
  const add = button(
    `Add a ${section.one}`,
    () => {
      const card = entryCard(name, section, {}, profile);
      card.open = true;
      list.append(card);
      card.querySelector("input").focus();
    },
    { class: "secondary" },
  );
  return [el("p", section.title, { class: "group" }), list, add];
}

// After AI rewrites an answer, a way back to what was in the box before.
export function offerUndo(host, before) {
  for (const input of host.querySelectorAll('[data-group="answers"]')) {
    const was = before[input.dataset.name];
    if (!was?.trim() || was === input.value) continue;
    const takeBack = () => {
      input.value = was;
      back.remove();
      input.focus();
    };
    const back = button("\u21ba", takeBack, {
      class: "undo",
      "aria-label": "Back to what you wrote",
      "aria-describedby": `${input.id}-label`,
      title: "Back to what you wrote",
    });
    input.after(back);
  }
}

export function renderDetails(host, values, profile) {
  const fields = Object.entries(FIELDS).map(([name, label]) => {
    const value = values.details[name] ?? "";
    const item = row({ group: "details", name, label, value, tag: sourceOf(value, profile) });
    if (name === "city") suggestCity(item);
    return item;
  });
  const answers = QUESTIONS.map((question) =>
    row({ group: "answers", name: question, label: question, value: values.answers[question] ?? "", area: true }),
  );
  host.replaceChildren(
    el("p", "Your details", { class: "group" }),
    withChildren(el("ul", "", { class: "fields" }), ...fields),
    ...Object.entries(SECTIONS).flatMap((section) => sectionList(section, values, profile)),
    withChildren(el("p", "Standard answers ", { class: "group" }), el("span", "Drafted by AI", { class: "tag brand" })),
    el(
      "p",
      "AI generated from your resume, LinkedIn profile and anything you write in these boxes. Edit them to match your real experience before you approve.",
      { class: "note" },
    ),
    withChildren(el("ul", "", { class: "fields" }), ...answers),
  );
}

export function readDetailsForm(host) {
  const values = { details: {}, answers: {} };
  for (const input of host.querySelectorAll("[data-group]"))
    values[input.dataset.group][input.dataset.name] = input.value;
  for (const name of Object.keys(SECTIONS))
    values[name] = [...host.querySelectorAll(`[data-section="${name}"]`)].map((card) =>
      Object.fromEntries([...card.querySelectorAll("[data-field]")].map((box) => [box.dataset.field, box.value])),
    );
  return values;
}
