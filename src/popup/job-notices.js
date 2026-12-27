// What the popup says about a job the person has dealt with: applied, closed or
// skipped, and the jobs still waiting to hear whether they applied.

import { ACTIONS, STEPS } from "../tools/actions.js";
import { jobName } from "../tools/applications.js";
import { shortDate } from "../ui/dates.js";
import { button, el } from "../ui/dom.js";

export function createJobNotices({ $, send, say, markButtons }) {
  // Focus goes to the pop-up itself, not its first button. Done here, because the
  // autofocus attribute is blocked in the panel, which is a frame on another site.
  $("finished-open").addEventListener("click", () => {
    $("finished-dialog").showModal();
    $("finished-dialog").focus();
  });
  $("finished-close").addEventListener("click", () => $("finished-dialog").close());
  // Jobs left at applying are asked about, since Parakh cannot always tell.
  function finishedRow({ id, title, company }) {
    const name = jobName({ title, company });
    const row = el("li");
    const press = (text, applied, props) => {
      const answer = async () => {
        await send({ action: ACTIONS.FORM, step: STEPS.APPLIED_ANSWER, jobId: id, applied });
        row.remove();
        showFinishedCount();
      };
      return button(text, answer, { "aria-label": `${text}: ${name}`, ...props });
    };
    const buttons = el("div", "", { class: "pair" });
    buttons.append(press("Yes, applied", true, { class: "primary" }), press("Not yet", false));
    row.append(el("p", name), buttons);
    return row;
  }

  async function askIfApplied() {
    const jobs = (await send({ action: ACTIONS.FORM, step: STEPS.APPLIED_PENDING })).data?.jobs ?? [];
    $("finished-list").replaceChildren(...jobs.map(finishedRow));
    showFinishedCount();
  }

  // Only the count shows until it is pressed, so a long list does not fill the popup.
  function showFinishedCount() {
    const left = $("finished-list").children.length;
    $("finished-count").textContent = left;
    $("finished").hidden = left === 0;
    if (!left) $("finished-dialog").close();
  }

  function sayApplied({ title, company, appliedAt }) {
    const when = appliedAt ? `, on ${shortDate(appliedAt)}` : "";
    $("already-note").textContent = `${jobName({ title, company })}${when}.`;
    $("already").hidden = false;
    $("already-mark").hidden = true;
  }

  function sayClosed({ id, title, company, closedAt, closedSeen }) {
    const name = jobName({ title, company });
    const how = closedSeen ? "Parakh saw the closed notice" : "You marked it closed";
    $("closed-note").textContent =
      `${name} no longer accepts applications.${closedAt ? ` ${how} on ${shortDate(closedAt)}.` : ""}`;
    $("closed-reopen").dataset.job = id;
    $("closed-notice").hidden = false;
    $("review").classList.add("job-closed"); // nothing else to do with this job
  }

  // A job the person passed over shows that, and a way back, and nothing else.
  function saySkipped({ id, title, company, skippedAt, score, missing }) {
    const name = el("p");
    name.append(el("strong", title), company ? ` at ${company}` : "");
    $("skipped-name").replaceChildren(name);
    const parts = [];
    if (score !== undefined) {
      const skills = missing ? `, ${missing} ${missing === 1 ? "skill" : "skills"} missing` : "";
      parts.push(`${score < 70 ? "Not a match: " : ""}${score} out of 100${skills}.`);
    }
    parts.push(`Skipped on ${shortDate(skippedAt)}.`);
    $("skipped-why").textContent = parts.join(" ");
    $("unskip").dataset.job = id;
    $("skipped-notice").hidden = false;
    $("review").classList.add("job-skipped");
  }

  $("unskip").addEventListener("click", async (event) => {
    const reply = await send({ action: ACTIONS.FORM, step: STEPS.UNSKIP, jobId: event.target.dataset.job });
    if (!reply.ok) return say(reply.error);
    $("skipped-notice").hidden = true;
    $("review").classList.remove("job-skipped");
    markButtons(null);
  });

  async function checkApplied() {
    const job = (await send({ action: ACTIONS.FORM, step: STEPS.APPLIED_HERE })).data?.job;
    if (job?.status === "skipped") saySkipped(job);
    else if (job?.status === "applied") sayApplied(job);
    else if (job) sayClosed(job);
  }

  $("closed-reopen").addEventListener("click", async (event) => {
    const reply = await send({ action: ACTIONS.FORM, step: STEPS.CLOSED_UNDO, jobId: event.target.dataset.job });
    if (!reply.ok) return say(reply.error);
    location.reload(); // draws the page again as a job that is open
  });

  return { askIfApplied, checkApplied, sayApplied, saySkipped };
}
