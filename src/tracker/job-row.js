// One row of the tracker. All text goes in as text nodes.

import { STATUSES, cleanUrl } from "../tools/applications.js";
import { el, withChildren } from "../ui/dom.js";

const REQUIREMENT_NAMES = { experience: "Experience", location: "Location", workMode: "Work mode", noticePeriod: "Notice period" };
const capital = (word) => word[0].toUpperCase() + word.slice(1);

export function describeJob({ company, savedAt, notMet = [] }) {
  const saved = `saved ${new Date(savedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  const first = company ? `${company}, ${saved}` : capital(saved);
  if (notMet.length === 0) return first;
  return `${first}. Not met: ${notMet.map((check) => REQUIREMENT_NAMES[check] ?? check).join(", ")}`;
}

export function jobRow(job, { onStatus, onRemove }) {
  const url = cleanUrl(job.url);
  const title = url ? el("a", job.title, { href: url, target: "_blank", rel: "noreferrer" }) : el("span", job.title);

  const select = withChildren(el("select", "", { "aria-label": `Status of ${job.title}` }), ...STATUSES.map((status) => el("option", capital(status), { value: status })));
  select.value = job.status;
  select.addEventListener("change", () => onStatus(job.id, select.value));

  const remove = el("button", "Remove", { type: "button", class: "link", "aria-label": `Remove ${job.title}` });
  remove.addEventListener("click", () => onRemove(job));

  return withChildren(
    el("li"),
    el("span", String(job.score), { class: "score" }),
    withChildren(el("div"), withChildren(el("p"), title), el("p", describeJob(job), { class: "note" })),
    select,
    remove,
  );
}
