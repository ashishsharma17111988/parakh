// Draws the reviews as a tree: a section per review, its model calls, and under
// each the tool calls that model call asked for. All text goes in as text.

import { el, withChildren } from "../ui/dom.js";
import { formatMs, timings, titleOf, toTree } from "./trace-model.js";

const STATUS = {
  running: "running",
  done: "done",
  cancelled: "cancelled",
  error: "failed",
  step_limit: "stopped at the limit on AI calls",
};
const TOOL_TONE = { ok: "good", error: "low" };

// A label such as [hidden] or [email hidden] stands out from the text around it.
const LABEL = /(\[[^[\]\n]*hidden[^[\]\n]*\])/;

function marked(tag, text, attributes) {
  const parts = text.split(LABEL).map((part, i) => (i % 2 ? el("span", part, { class: "masked" }) : part));
  return withChildren(el(tag, "", attributes), ...parts);
}

// A row that opens. `key` names it, so it stays open when the page redraws.
function section(key, className, summary, ...body) {
  const details = el("details", "", { class: className, "data-key": key });
  return withChildren(details, withChildren(el("summary"), ...summary), ...body);
}

function row({ key, name, why, note, ms, longest }, body) {
  const bar = el("i");
  bar.style.width = `${longest ? Math.max(2, ((ms ?? 0) / longest) * 100) : 0}%`;
  const summary = [
    withChildren(
      el("span", "", { class: "what" }),
      name,
      ...(why ? [marked("span", why, { class: "why" })] : []),
      note,
    ),
    withChildren(el("span", "", { class: "bar-track", "aria-hidden": "true" }), bar),
    el("span", formatMs(ms), { class: "time" }),
  ];
  return section(key, "row", summary, withChildren(el("div", "", { class: "inside" }), ...body));
}

function modelRow(key, { step, sent, text, asked, ms }, longest) {
  const decision = asked.length > 0 ? `Asked for ${asked.join(", ")}` : "Wrote the answer";
  const inside = [el("p", `${sent} messages of history sent.`, { class: "note" })];
  if (text) inside.push(marked("p", text, { class: "said" }));
  const name = el("strong", `Model call ${step}`);
  return row({ key, name, note: el("span", decision, { class: "note" }), ms, longest }, inside);
}

// The model's reason comes before what the tool answered, as it did in the run.
function toolRow(key, { name, status, reason, summary, input, output, ms }, longest) {
  const title = withChildren(el("strong", "Tool "), el("code", name));
  const note = marked("span", summary, { class: TOOL_TONE[status] ?? "note" });
  const inside = [el("p", "Input", { class: "note" }), marked("pre", input)];
  if (output) inside.push(el("p", "Result", { class: "note" }), marked("pre", output));
  return row({ key, name: title, why: reason, note, ms, longest }, inside);
}

function review({ run, number }) {
  const { total, longest, text } = timings(run.steps);
  const score = run.card.match?.score;
  const when = new Date(run.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  const facts = [`Review ${number}`, when, STATUS[run.status] ?? run.status];
  if (typeof score === "number") facts.push(`score ${score}`);

  const calls = toTree(run.steps).map(({ model, tools }, index) => {
    const key = `${run.id} ${index}`;
    const children = tools.map((tool, i) => withChildren(el("li"), toolRow(`${key} ${i}`, tool, longest)));
    const item = withChildren(el("li"), modelRow(key, model, longest));
    if (children.length > 0) item.append(withChildren(el("ul"), ...children));
    return item;
  });

  return section(
    run.id,
    "review",
    [
      withChildren(
        el("span", "", { class: "what" }),
        marked("strong", titleOf(run)),
        el("span", facts.join(" · "), { class: "note" }),
      ),
      el("span", formatMs(total), { class: "time" }),
    ],
    withChildren(
      el("div", "", { class: "inside" }),
      el("p", text, { class: "note" }),
      ...(run.error ? [marked("p", run.error, { class: "low" })] : []),
      withChildren(el("ol", "", { class: "tree" }), ...calls),
    ),
  );
}

const seen = new Set(); // reviews already shown

// Redraws everything, keeping what was open and where the keyboard was. A
// review that appears for the first time opens if it is the newest.
export function renderReviews(list, reviews) {
  const rows = () => [...list.querySelectorAll("details")];
  const open = new Set(
    rows()
      .filter((item) => item.open)
      .map((item) => item.dataset.key),
  );
  const focused = list.contains(document.activeElement) ? document.activeElement.closest("details")?.dataset.key : null;

  list.replaceChildren(...reviews.map(review));
  const newest = reviews[0]?.run.id;
  for (const item of rows()) {
    const { key } = item.dataset;
    item.open = open.has(key) || (key === newest && !seen.has(key));
    if (key === focused) item.querySelector("summary").focus();
  }
  reviews.forEach(({ run }) => seen.add(run.id));
}
