// Draws the rating card from a run record. It only reads the record, so it can
// be redrawn at any time. How the agent got there is on the trace page.

import { el, withChildren } from "../ui/dom.js";

const REQUIREMENT_NAMES = { experience: "Experience", location: "Location", workMode: "Work mode", noticePeriod: "Notice period" };
const REQUIREMENT_STATUS = { pass: ["Met", "good"], fail: ["Not met", "bad"] };
const NOT_CHECKED = ["Not checked", "note"];

const STATUS_TEXT = {
  running: "Reviewing the job...",
  done: "Review finished.",
  cancelled: "Review cancelled.",
  step_limit: "The review stopped before it finished. Try again.",
};

export const statusText = (run) => (run.status === "error" ? run.error : STATUS_TEXT[run.status]);

function skillChips(title, items, tone) {
  if (items.length === 0) return [];
  const label = (item) => (item.importance === "preferred" ? `${item.skill} (preferred)` : item.skill);
  return [el("h3", title), withChildren(el("ul", "", { class: "chips" }), ...items.map((item) => el("li", label(item), { class: tone })))];
}

function quotes({ matched, missing, unverified }) {
  const line = (item) => {
    const note = item.status === "unverified" ? ` Not counted: ${item.reason}` : "";
    return el("li", `${item.skill}: "${item.evidence}"${note}`, { class: "note" });
  };
  return withChildren(el("details"), el("summary", "Quotes from the job text"), withChildren(el("ul"), ...[...matched, ...missing, ...unverified].map(line)));
}

function requirementList(requirements) {
  const items = requirements.map(({ check, status, detail }) => {
    const [word, tone] = REQUIREMENT_STATUS[status] ?? NOT_CHECKED;
    return withChildren(el("li"), el("strong", `${word}: `, { class: tone }), `${REQUIREMENT_NAMES[check]}. ${detail}`);
  });
  return [el("h3", "Hard requirements"), withChildren(el("ul"), ...items)];
}

export function renderCard(host, { status, card, answer }) {
  const { job, match, requirements } = card;
  host.hidden = status === "running" || (!match && !answer);
  if (host.hidden) return host.replaceChildren();

  const children = job ? [el("p", job.title, { class: "job" })] : [];
  if (match) {
    const total = match.matched.length + match.missing.length;
    children.push(
      withChildren(el("p", String(match.score), { class: "score" }), el("small", " out of 100")),
      el("p", `You have ${match.matched.length} of the ${total} skills found in the job. The score is a signal, not a verdict.`, { class: "note" }),
      ...skillChips("Matched", match.matched, "good"),
      ...skillChips("Missing", match.missing, "bad"),
      quotes(match),
    );
  } else {
    children.push(el("p", "No score, because the skills were not compared."));
  }
  if (requirements) children.push(...requirementList(requirements));
  if (answer) children.push(el("h3", "Summary"), el("p", answer, { class: "answer" }));
  host.replaceChildren(...children);
}
