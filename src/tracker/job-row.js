// One card in the tracker. All text goes in as text nodes.

import { STATUSES, cleanUrl } from "../tools/applications.js";
import { el, withChildren } from "../ui/dom.js";
import { matchBand } from "./summary.js";

const REQUIREMENT_NAMES = { experience: "Experience", location: "Location", workMode: "Work mode", noticePeriod: "Notice period" };
const RING_COLOURS = { good: "#12b76a", fair: "#f79009", low: "#f04438" };
export const capital = (word) => word[0].toUpperCase() + word.slice(1);

export function describeJob({ company, savedAt, status }) {
  const saved = `${status === "skipped" ? "rated" : "saved"} ${new Date(savedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  return company ? `${company} · ${saved}` : capital(saved);
}

function ring(score, tone) {
  const node = withChildren(el("div", "", { class: "ring" }), el("span", String(score)));
  // Set through the style object, which the page's security policy allows.
  node.style.background = `conic-gradient(${RING_COLOURS[tone]} ${score}%, var(--line) 0)`;
  return node;
}

function tags({ score, notMet = [] }) {
  const { label, tone } = matchBand(score);
  const unmet = notMet.map((check) => el("span", `${REQUIREMENT_NAMES[check] ?? check} not met`, { class: "tag low" }));
  return withChildren(el("div", "", { class: "tags" }), el("span", label, { class: `tag ${tone}` }), ...unmet);
}

export function jobRow(job, { onStatus, onRemove }) {
  const url = cleanUrl(job.url);
  const title = url ? el("a", job.title, { href: url, target: "_blank", rel: "noreferrer" }) : el("span", job.title);

  const select = withChildren(el("select", "", { "aria-label": `Status of ${job.title}` }), ...STATUSES.map((status) => el("option", capital(status), { value: status })));
  select.value = job.status;
  select.addEventListener("change", () => onStatus(job.id, select.value));

  const remove = el("button", "×", { type: "button", class: "remove", "aria-label": `Remove ${job.title}`, title: "Remove" });
  remove.addEventListener("click", () => onRemove(job));

  return withChildren(
    el("li"),
    ring(job.score, matchBand(job.score).tone),
    withChildren(el("div"), withChildren(el("p", "", { class: "title" }), title), el("p", describeJob(job), { class: "meta" }), tags(job)),
    select,
    remove,
  );
}
