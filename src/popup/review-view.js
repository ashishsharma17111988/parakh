// Draws the rating card from a run record. It only reads the record, so it can
// be redrawn at any time. How the agent got there is on the trace page.

import { el, withChildren } from "../ui/dom.js";
import { scoreRing } from "../ui/score-ring.js";
import { missingTag, plusNote } from "./skill-tag.js";

const REQUIREMENT_NAMES = {
  experience: "Experience",
  location: "Location",
  workMode: "Work mode",
  noticePeriod: "Notice period",
};
const REQUIREMENT_WORDS = { pass: ["met", "good"], fail: ["not met", "low"] };
const NOT_CHECKED = ["not checked", "quiet"];

const STATUS_TEXT = {
  running: "Reviewing the job...",
  done: "Review finished.",
  cancelled: "Review cancelled.",
  step_limit: "The review stopped before it finished. Try again.",
};

export const statusText = (run) => (run.status === "error" ? run.error : STATUS_TEXT[run.status]);

const tagList = (items) =>
  withChildren(
    el("ul", "", { class: "tags" }),
    ...items.map(([text, tone]) => el("li", text, { class: `tag ${tone}` })),
  );

function skillTags({ matched, missing }, actions) {
  const label = (item) => (item.importance === "preferred" ? `${item.skill} (preferred)` : item.skill);
  return withChildren(
    el("ul", "", { class: "tags" }),
    ...matched.map((item) => el("li", label(item), { class: "tag good" })),
    ...missing.map((item) => missingTag(item.skill, label(item), actions, { inferred: Boolean(item.relatedTo) })),
  );
}

// Says why a skill is yellow, what + does, and what happens after pressing it.
function hints({ missing }, actions, saved) {
  const open = missing.filter((item) => !actions.has(item.skill));
  const lines = open
    .filter((item) => item.relatedTo)
    .map((item) =>
      el("p", `${item.skill}: inferred from your ${item.relatedTo} work, but not in your skills yet.`, {
        class: "hint fair",
      }),
    );
  if (open.length > 0) lines.push(plusNote());
  if (open.length === missing.length) return lines;
  const counts = el("p", "Added to your skills. It counts the next time you review.", { class: "note" });
  if (saved) return [...lines, counts]; // a saved review has "Review again" above
  const again = el("button", "Review again", { class: "link", type: "button" });
  again.addEventListener("click", actions.reviewAgain);
  return [...lines, counts, again];
}

const requirementTags = (requirements) =>
  tagList(
    requirements.map(({ check, status }) => {
      const [word, tone] = REQUIREMENT_WORDS[status] ?? NOT_CHECKED;
      return [`${REQUIREMENT_NAMES[check]} ${word}`, tone];
    }),
  );

// The quotes and the reasons, for someone who wants to check the rating.
function details(match, requirements = []) {
  const quote = (item) => {
    const note = item.status === "unverified" ? ` Not counted: ${item.reason}` : "";
    return el("li", `${item.skill}: "${item.evidence}"${note}`, { class: "note" });
  };
  const quotes = match ? [...match.matched, ...match.missing, ...match.unverified].map(quote) : [];
  const reasons = requirements.map(({ check, detail }) =>
    el("li", `${REQUIREMENT_NAMES[check]}. ${detail}`, { class: "note" }),
  );
  return withChildren(el("details"), el("summary", "Why this rating"), withChildren(el("ul"), ...reasons, ...quotes));
}

// The card shows only what tools worked out. The model's own wording stays in
// the trace, because a page can talk it into claiming any score (ADR 0004).
export function renderCard(host, { status, card, savedAt }, actions) {
  const { job, posting, match, requirements } = card;
  host.hidden = status === "running" || (!match && status !== "done");
  if (host.hidden) return host.replaceChildren();

  const title = posting?.title || job?.title;
  const found = match ? `${match.matched.length} of ${match.matched.length + match.missing.length} skills` : "";
  const heading = withChildren(
    el("div"),
    el("p", title ?? "", { class: "job" }),
    el("p", [posting?.company, found].filter(Boolean).join(" · "), { class: "note" }),
  );
  const summary = withChildren(
    el("div", "", { class: "summary" }),
    ...(match ? [scoreRing(match.score, { spoken: "out of 100" })] : []),
    heading,
  );

  const children = [summary];
  if (match)
    children.push(el("h3", "Skills", { class: "group" }), skillTags(match, actions), ...hints(match, actions, savedAt));
  else children.push(el("p", "No score, because the skills could not be compared. Try the review again."));
  if (requirements) children.push(el("h3", "Requirements", { class: "group" }), requirementTags(requirements));
  if (match || requirements) children.push(details(match, requirements));
  if (match) children.push(el("p", "The score is a signal, not a verdict.", { class: "note" }));
  host.replaceChildren(...children);
}
