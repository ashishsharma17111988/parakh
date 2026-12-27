// The popup. It starts and cancels reviews and draws the record the worker
// keeps in session storage. It holds no review state of its own, so closing
// and reopening it loses nothing.

import { RUN_KEY } from "../agent/run-view.js";
import { parseLinkedInUrl } from "../settings/profile-form.js";
import { cleanUrl } from "../tools/applications.js";
import { readProfile } from "../tools/profile.js";
import { showsSkill } from "../tools/quick-check.js";
import { jobTabs } from "../ports/job-tab.js";
import { renderBrandBar, showMenu } from "../ui/brand.js";
import { el, withChildren } from "../ui/dom.js";
import { createFollowView } from "../ui/follow-view.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderNoPassphrase, renderUnlockForm, resetLink } from "../vault/vault-ui.js";
import { renderQuick } from "./quick-view.js";
import { renderCard, statusText } from "./review-view.js";
import { createWindowBar } from "./window-bar.js";

const { vault, storage } = createProtectedStorage(chrome);
const $ = (id) => document.getElementById(id);

async function send(message) {
  const reply = await chrome.runtime.sendMessage(message).catch(() => null);
  if (reply?.locked) await showGate();
  return reply ?? { ok: false, error: "The background worker did not answer. Close Parakh and open it again." };
}

function say(text) {
  $("status").textContent = text;
  $("status").classList.remove("sr-only");
}

let tabUrl = ""; // the page Parakh was opened on
let mySkills = new Set(); // in lower case
let myText = ""; // resume and LinkedIn, to tell which skills came from them
const removedSkills = new Set(); // taken off with ×, so the card offers + again
let pendingSkill = null; // waiting for the first-time confirmation
let plusExplained = false;
const PLUS_EXPLAINED_KEY = "plusExplained"; // a plain yes or no, nothing personal
let onScreen = {}; // the run and the quick check now shown, to redraw after +
let onProfile = false; // a profile page offers to save it, not to review it
let shownId = null; // the run on screen, so a new one resets the job buttons

const jobButtons = () => [
  { button: $("apply-job"), action: "apply_job", label: "Apply", done: "Applying", status: "applying" },
  { button: $("save-job"), action: "save_job", label: "Save", done: "Saved", status: "saved" },
  { button: $("skip-job"), action: "skip_job", label: "Skip", done: "Skipped", status: "skipped" },
];

// Shows which of the three the job ended up as.
function markButtons(status) {
  $("apply-note").hidden = status !== "applying"; // says what Apply did and did not do
  for (const choice of jobButtons()) {
    choice.button.disabled = choice.status === status;
    choice.button.textContent = choice.status === status ? choice.done : choice.label;
  }
}

// A closed job has nothing to apply to, save or skip, only a way back.
function markClosed(closed) {
  $("closed-mark").dataset.closed = closed ? "yes" : "";
  $("closed-mark").textContent = closed ? "Marked closed. Undo" : "Job closed";
  if (closed) $("job-actions").hidden = $("apply-note").hidden = true;
}

function showActions(run) {
  $("job-actions").hidden = run?.status === "running" || !run?.card.match;
  $("already-mark").hidden = $("closed-mark").hidden = $("job-actions").hidden;
  if ($("job-actions").hidden) $("apply-note").hidden = true;
  if (run?.id === shownId) return markClosed($("closed-mark").dataset.closed === "yes");
  shownId = run?.id ?? null;
  markClosed(false);
  markButtons(null);
}

function showImprove(run) {
  const missing = run && run.status !== "running" ? (run.card.match?.missing ?? []) : [];
  $("improve").hidden = missing.length === 0;
  if (missing.length === 0) return;
  $("improve-count").textContent = `${missing.length} ${missing.length === 1 ? "skill" : "skills"} missing`;
  $("improve-link").href = `../resume-page/resume.html?job=${encodeURIComponent(run.id)}`;
}

// The waiting screen: a spinner, what is happening and a way to stop.
function showBusy(busy) {
  $("progress").className = busy ? "card busy" : "";
  $("limit-note").hidden = true;
  for (const id of ["spinner", "busy-note", "cancel"]) $(id).hidden = !busy;
}

// One main button at a time. "Review this job" steps back to a small link once
// the rating on screen is for the page in front.
function offerReview({ rated }) {
  const pasting = !$("paste-box").hidden;
  $("start").hidden = !pasting && (rated || !$("quick").hidden);
  $("again").hidden = pasting || !rated;
}

async function loadSkills() {
  const profile = await readProfile(storage);
  mySkills = new Set((profile?.skills ?? []).map((skill) => skill.toLowerCase()));
  myText = `${profile?.resumeText ?? ""}\n${profile?.linkedinText ?? ""}`;
  plusExplained = Boolean(await storage.get(PLUS_EXPLAINED_KEY));
}

function redraw() {
  if (onScreen.quick) renderQuick($("quick"), onScreen.quick, reviewWithAi, skillActions);
  else if (onScreen.run) renderCard($("card"), onScreen.run, skillActions);
}

async function changeSkill(skill, adding) {
  const reply = await send({ action: "set_skill", skill, have: adding, runId: onScreen.run?.id });
  if (!reply.ok) return say(reply.error);
  const name = skill.toLowerCase();
  if (adding) mySkills.add(name);
  else mySkills.delete(name);
  if (adding) removedSkills.delete(name);
  else removedSkills.add(name);
  redraw();
}

// What the cards need for the skill buttons.
const skillActions = {
  has: (skill) => mySkills.has(skill.toLowerCase()),
  removed: (skill) => removedSkills.has(skill.toLowerCase()),
  // Only a skill that is not in the resume or LinkedIn can be taken off here.
  removable: (skill) => mySkills.has(skill.toLowerCase()) && !showsSkill(myText, skill),
  remove: (skill) => changeSkill(skill, false),
  add(skill) {
    if (plusExplained) return changeSkill(skill, true);
    pendingSkill = skill;
    redraw();
  },
  pending: () => pendingSkill,
  async confirm() {
    const skill = pendingSkill;
    pendingSkill = null;
    plusExplained = true;
    await storage.set(PLUS_EXPLAINED_KEY, true);
    await changeSkill(skill, true);
  },
  cancel() {
    pendingSkill = null;
    redraw();
  },
};

function showSaved(run) {
  $("saved").hidden = !run?.savedAt || run.status !== "done";
  if ($("saved").hidden) return;
  const when = new Date(run.savedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  $("saved-when").textContent = `Saved review · ${when} · no AI call`;
  $("saved-changed").hidden = !run.profileChanged;
}

const forThisPage = (run) => Boolean(run?.card.job?.url) && cleanUrl(run.card.job.url) === cleanUrl(tabUrl);

function draw(run) {
  if (onProfile) return;
  onScreen = { run };
  $("quick").hidden = true; // the AI review takes over from the free check
  showActions(run);
  showImprove(run);
  const running = run?.status === "running";
  $("start-form").hidden = running;
  showBusy(running);
  if (run?.status === "step_limit") {
    $("progress").className = "card limit";
    $("limit-note").hidden = false;
  }
  $("card").hidden = !run;
  if (run) {
    if ($("status").textContent !== statusText(run)) say(statusText(run));
    // The card says it is finished, so the line is only for screen readers.
    $("status").classList.toggle("sr-only", run.status === "done");
    renderCard($("card"), run, skillActions);
  }
  showSaved(run);
  offerReview({ rated: forThisPage(run) && !$("card").hidden });
  if (run?.savedAt) $("again").hidden = true; // the saved line has its own
}

// Shows the passphrase screen when needed. Returns true once Parakh is unlocked.
async function showGate() {
  const status = await vault.status();
  const gate = $("gate");
  gate.hidden = status === "unlocked";
  $("review").hidden = status !== "unlocked";
  showMenu($("app-bar"), status === "unlocked");
  $("follow-mini").hidden = status !== "unlocked";
  if (status === "none") renderNoPassphrase(gate);
  if (status === "locked") {
    const host = el("div");
    gate.replaceChildren(
      host,
      el("p", "Locks again after 30 minutes without use, or when the browser closes.", { class: "note" }),
    );
    renderUnlockForm({ host, vault, onUnlocked: start });
    gate.append(resetLink());
  }
  return status === "unlocked";
}

async function openTabUrl() {
  const [tab] = await jobTabs(chrome).tabs.query({ active: true, currentWindow: true });
  return tab?.url ?? "";
}

// Apply goes to the posting, unless that is already the page in front.
async function showPosting(url) {
  if (url && url !== cleanUrl(await openTabUrl())) window.open(url, "_blank", "noopener,noreferrer");
}

// The box appears only after Parakh failed to read the open page.
async function ask(action) {
  const pastedText = $("paste-text").value;
  const reply = await send({ action, ...(pastedText && { pastedText }) });
  if (!reply.ok) say(reply.error);
  if (reply.ok || reply.offerPaste) $("paste-box").hidden = reply.ok && !pastedText;
  if (reply.offerPaste) $("paste-text").focus();
  return reply;
}

async function reviewWithAi(button) {
  button.disabled = true;
  const reply = await ask("start_run");
  button.disabled = false;
  if (!reply.ok) return;
  $("quick").hidden = true;
  $("paste-text").value = "";
  $("paste-box").hidden = true;
}

// Pressing Review runs the free check. The model is asked only from its card.
$("start-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("start").disabled = true;
  const reply = await ask("quick_check");
  $("start").disabled = false;
  if (!reply.ok) return;
  for (const id of ["card", "apply-note", "improve"]) $(id).hidden = true;
  for (const id of ["job-actions", "already-mark", "closed-mark"]) $(id).hidden = false;
  shownId = null; // another job, so the buttons start fresh
  markClosed(false);
  markButtons(null);
  say("");
  showBusy(false);
  onScreen = { quick: reply.data };
  $("saved").hidden = true;
  renderQuick($("quick"), reply.data, reviewWithAi, skillActions);
  $("quick").hidden = false;
  offerReview({ rated: false });
});

$("saved-again").addEventListener("click", () => reviewWithAi($("saved-again")));
$("again").addEventListener("click", () => $("start-form").requestSubmit());
$("cancel").addEventListener("click", () => send({ action: "cancel_run" }));

// Says which job the buttons are for when only the quick check is on screen.
const quickJob = () => (onScreen.quick ? { quickId: onScreen.quick.id } : {});

for (const { button, action } of jobButtons()) {
  button.addEventListener("click", async () => {
    button.disabled = true;
    const reply = await send({ action, ...quickJob() });
    if (!reply.ok) {
      button.disabled = false;
      say(reply.error);
      return;
    }
    markButtons(reply.data.saved.status);
    if (action === "skip_job" && reply.data.saved.status === "skipped")
      saySkipped({ ...reply.data.saved, skippedAt: new Date().toISOString() });
    if (action === "apply_job") await showPosting(reply.data.saved.url);
  });
}

// Focus goes to the pop-up itself, not its first button. Done here, because the
// autofocus attribute is blocked in the panel, which is a frame on another site.
$("finished-open").addEventListener("click", () => {
  $("finished-dialog").showModal();
  $("finished-dialog").focus();
});
$("finished-close").addEventListener("click", () => $("finished-dialog").close());
$("fill-form").addEventListener("click", async () => {
  $("fill-form").disabled = true;
  const reply = await send({ action: "form", step: "fill" });
  if (reply.ok) return windowBar.done(); // the page shows what happens next
  $("fill-form").disabled = false;
  say(reply.error);
});

// On a form there is nothing to review: the card says where the form stands.
async function offerFill() {
  const { found, signUp, filled, total, yours = [] } = (await send({ action: "form", step: "detect" })).data ?? {};
  $("apply-form").hidden = !found;
  if (signUp) {
    $("apply-form-h").textContent = "Sign-up form found";
    $("apply-form-note").textContent =
      "Fills your email from your saved details. Passwords are yours to type, and it never presses Create account.";
    $("fill-form").textContent = "Fill my email";
  } else if (found) {
    $("apply-form-h").textContent = "Application form";
    if (filled) $("apply-form-note").textContent = `${filled} of ${total} fields are filled.`;
    $("apply-form-yours").textContent = `Only you can do: ${yours.join(", ")}`;
    $("apply-form-yours").hidden = yours.length === 0;
  }
  $("review").classList.toggle("on-form", Boolean(found));
}

// A browser pop-up, a panel on the page, or a tab of its own.
const windowBar = createWindowBar({ win: window, chromeApi: chrome });
document.documentElement.classList.add(windowBar.view);

// Jobs left at applying are asked about, since Parakh cannot always tell.
function finishedRow({ id, title, company }) {
  const name = company ? `${title} at ${company}` : title;
  const row = el("li");
  const press = (text, applied, props) => {
    const button = el("button", text, { type: "button", "aria-label": `${text}: ${name}`, ...props });
    button.addEventListener("click", async () => {
      await send({ action: "form", step: "applied_answer", jobId: id, applied });
      row.remove();
      showFinishedCount();
    });
    return button;
  };
  const buttons = el("div", "", { class: "pair" });
  buttons.append(press("Yes, applied", true, { class: "primary" }), press("Not yet", false));
  row.append(el("p", name), buttons);
  return row;
}

async function askIfApplied() {
  const jobs = (await send({ action: "form", step: "applied_pending" })).data?.jobs ?? [];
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
  $("already-note").textContent = `${title}${company ? ` at ${company}` : ""}${when}.`;
  $("already").hidden = false;
  $("already-mark").hidden = true;
}

const shortDate = (when) => new Date(when).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function sayClosed({ id, title, company, closedAt, closedSeen }) {
  const name = company ? `${title} at ${company}` : title;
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
  const reply = await send({ action: "form", step: "unskip", jobId: event.target.dataset.job });
  if (!reply.ok) return say(reply.error);
  $("skipped-notice").hidden = true;
  $("review").classList.remove("job-skipped");
  markButtons(null);
});

async function checkApplied() {
  const job = (await send({ action: "form", step: "applied_here" })).data?.job;
  if (job?.status === "skipped") saySkipped(job);
  else if (job?.status === "applied") sayApplied(job);
  else if (job) sayClosed(job);
}

$("closed-reopen").addEventListener("click", async (event) => {
  const reply = await send({ action: "form", step: "closed_undo", jobId: event.target.dataset.job });
  if (!reply.ok) return say(reply.error);
  location.reload(); // draws the page again as a job that is open
});

$("already-mark").addEventListener("click", async () => {
  const reply = await send({ action: "form", step: "applied_rated", ...quickJob() });
  if (!reply.ok) return say(reply.error);
  markButtons(null);
  sayApplied({ ...reply.data.saved, appliedAt: new Date().toISOString() });
});

$("closed-mark").addEventListener("click", async () => {
  const undo = $("closed-mark").dataset.closed === "yes";
  // Undo puts the job back as merely rated.
  const what = undo ? { action: "skip_job", undo: true } : { action: "form", step: "closed_rated" };
  const reply = await send({ ...what, ...quickJob() });
  if (!reply.ok) return say(reply.error);
  markButtons(null);
  const closed = reply.data.saved.status === "closed";
  $("job-actions").hidden = closed;
  markClosed(closed);
  if (closed) await checkApplied();
});

$("linkedin-save").addEventListener("click", async () => {
  say("Reading the page...");
  const reply = await send({ action: "capture_linkedin" });
  say(reply.ok ? `Saved ${reply.data.characters} characters of your profile. You can close this.` : reply.error);
});

let updated = false; // a change that arrives before the get_run reply is newer than the reply
chrome.storage.session.onChanged.addListener((changes) => {
  if (!changes[RUN_KEY]) return;
  updated = true;
  draw(changes[RUN_KEY].newValue);
});

async function start() {
  if (!(await showGate())) return;
  tabUrl = await openTabUrl();
  askIfApplied();
  onProfile = parseLinkedInUrl(tabUrl) !== null;
  $("linkedin").hidden = !onProfile;
  $("start-form").hidden = onProfile;
  if (onProfile) return;
  offerFill();
  await loadSkills();
  const reply = await send({ action: "get_run" });
  if (!reply.ok) return say(reply.error);
  const { run } = reply.data;
  // A page rated before shows that rating again, which costs no model call.
  // A saved one is looked up again, in case the profile has changed since.
  if (run?.status !== "running" && (run?.savedAt || !forThisPage(run))) {
    const saved = await send({ action: "open_saved", url: tabUrl });
    if (saved.data?.found) {
      draw((await send({ action: "get_run" })).data.run);
      return checkApplied();
    }
  }
  // A finished rating of another page says nothing about this one.
  const elsewhere = run?.status !== "running" && run?.card.job?.url && !forThisPage(run);
  if (!updated) draw(elsewhere ? null : run);
  await checkApplied();
}

// A small switch in the header, beside the menu.
function addFollowSwitch() {
  const title = "Comes along when Apply opens another site. Your browser asks to allow all websites.";
  const box = el("input", "", {
    id: "follow",
    type: "checkbox",
    role: "switch",
    "aria-label": "Follow me",
  });
  const label = withChildren(el("label", "", { id: "follow-mini", title, hidden: "" }), box, el("span", "Follow me"));
  $("app-bar").querySelector("nav").before(label);
}

renderBrandBar($("app-bar"), { popup: true, inline: windowBar.view === "tabbed" });
windowBar.addTo($("app-bar"));
addFollowSwitch();
createFollowView();
start();
