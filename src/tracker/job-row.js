// One card in the tracker. All text goes in as text nodes.

import { cleanUrl } from "../tools/applications.js";
import { el, withChildren } from "../ui/dom.js";
import { matchBand } from "./summary.js";

const REQUIREMENT_NAMES = { experience: "Experience", location: "Location", workMode: "Work mode", noticePeriod: "Notice period" };
const RING_COLOURS = { good: "#12b76a", fair: "#f79009", low: "#f04438" };
// What a person can do with a job. Apply opens the posting and marks it applying.
// Applied is not here: only an application sets it (apply assist, iteration 7),
// and an applied job has no buttons.
const MOVES = { applying: "Apply", saved: "Save", skipped: "Skip" };
const STATUS_TONES = { saved: "brand", applying: "fair", applied: "good", skipped: "quiet" };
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

  const remove = el("button", "×", { type: "button", class: "remove", "aria-label": `Remove ${job.title}`, title: "Remove" });
  remove.addEventListener("click", () => onRemove(job));

  const offered = job.status === "applied" ? [] : Object.keys(MOVES).filter((status) => status !== job.status && (status !== "applying" || url));
  const moves = offered.map((status) => {
    const button = el("button", MOVES[status], { type: "button", "aria-label": `${MOVES[status]}: ${job.title}` });
    button.addEventListener("click", () => {
      if (status === "applying") window.open(url, "_blank", "noopener,noreferrer");
      onStatus(job.id, status);
    });
    return button;
  });
  const state = el("p", capital(job.status), { class: `tag ${STATUS_TONES[job.status]}` });

  return withChildren(
    el("li"),
    ring(job.score, matchBand(job.score).tone),
    withChildren(el("div"), withChildren(el("p", "", { class: "title" }), title), el("p", describeJob(job), { class: "meta" }), tags(job)),
    withChildren(el("div", "", { class: "side" }), state, withChildren(el("div", "", { class: "moves" }), ...moves)),
    remove,
  );
}
