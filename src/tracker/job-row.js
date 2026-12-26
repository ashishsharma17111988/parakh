// One card in the tracker. All text goes in as text nodes.

import { cleanUrl } from "../tools/applications.js";
import { shortDate } from "../ui/dates.js";
import { el, withChildren } from "../ui/dom.js";
import { scoreRing } from "../ui/score-ring.js";
import { matchBand } from "./summary.js";

const REQUIREMENT_NAMES = {
  experience: "Experience",
  location: "Location",
  workMode: "Work mode",
  noticePeriod: "Notice period",
};
// What a person can do with a job. Apply opens the posting and marks it applying.
// Applied is not one of them: it comes from a confirmation page, or from the
// question below. An applied job has no buttons, and a closed one cannot be applied to.
const MOVES = { applying: "Apply", saved: "Save", skipped: "Skip" };
const STATUS_TONES = { saved: "brand", applying: "fair", applied: "good", skipped: "quiet", closed: "quiet" };
export const capital = (word) => word[0].toUpperCase() + word.slice(1);

export function describeJob({ company, savedAt, status }) {
  const saved = `${status === "skipped" ? "rated" : "saved"} ${shortDate(savedAt)}`;
  return company ? `${company} · ${saved}` : capital(saved);
}

function tags({ score, notMet = [] }) {
  const { label, tone } = matchBand(score);
  const unmet = notMet.map((check) => el("span", `${REQUIREMENT_NAMES[check] ?? check} not met`, { class: "tag low" }));
  return withChildren(el("div", "", { class: "tags" }), el("span", label, { class: `tag ${tone}` }), ...unmet);
}

function improveLink({ id, title, missingSkills = [] }) {
  if (missingSkills.length === 0) return [];
  const href = `../resume-page/resume.html?job=${encodeURIComponent(id)}`;
  return [el("a", "Improve resume", { href, class: "improve", "aria-label": `Improve resume for ${title}` })];
}

// Asked of a job still at applying, since Parakh cannot always tell.
function finishedQuestion({ id, title }, { onStatus, onNotYet }) {
  const press = (text, work) => {
    const button = el("button", text, { type: "button", "aria-label": `${text}: ${title}` });
    button.addEventListener("click", () => work(id));
    return button;
  };
  return withChildren(
    el("div", "", { class: "finished" }),
    el("span", "Did you finish applying?"),
    press("Yes, applied", () => onStatus(id, "applied")),
    press("Not yet", onNotYet),
  );
}

export function jobRow(job, actions) {
  const { onStatus, onRemove, askable } = actions;
  const url = cleanUrl(job.url);
  const title = url ? el("a", job.title, { href: url, target: "_blank", rel: "noreferrer" }) : el("span", job.title);

  const remove = el("button", "×", {
    type: "button",
    class: "remove",
    "aria-label": `Remove ${job.title}`,
    title: "Remove",
  });
  remove.addEventListener("click", () => onRemove(job));

  const offered =
    job.status === "applied"
      ? []
      : Object.keys(MOVES).filter(
          (status) => status !== job.status && (status !== "applying" || (url && job.status !== "closed")),
        );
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
    scoreRing(job.score),
    withChildren(
      el("div"),
      withChildren(el("p", "", { class: "title" }), title),
      el("p", describeJob(job), { class: "meta" }),
      tags(job),
      ...improveLink(job),
      ...(job.status === "applying" && askable(job.id) ? [finishedQuestion(job, actions)] : []),
    ),
    withChildren(el("div", "", { class: "side" }), state, withChildren(el("div", "", { class: "moves" }), ...moves)),
    remove,
  );
}
