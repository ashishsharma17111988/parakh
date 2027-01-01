// The popup. It starts and cancels reviews and draws the record the worker
// keeps in session storage. It holds no review state of its own, so closing
// and reopening it loses nothing.

import { resumeGaps } from "../tools/rescore.js";
import { ACTIONS, REVIEW_ASKED_KEY, STEPS } from "../tools/actions.js";
import { RUN_KEY } from "../agent/run-view.js";
import { parseLinkedInUrl } from "../settings/profile-form.js";
import { cleanUrl } from "../tools/applications.js";
import { readProfile } from "../tools/profile.js";
import { showsSkill } from "../tools/quick-check.js";
import { jobTabs } from "../ports/job-tab.js";
import { renderBrandBar, showMenu } from "../ui/brand.js";
import { shortDate } from "../ui/dates.js";
import { el, withChildren } from "../ui/dom.js";
import { createFollowView } from "../ui/follow-view.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderNoPassphrase, renderUnlockForm, resetLink } from "../vault/vault-ui.js";
import { createJobNotices } from "./job-notices.js";
import { renderCutAsk, renderQuick } from "./quick-view.js";
import { renderCard, statusText } from "./review-view.js";
import { skillKey } from "../tools/skill-merge.js";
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

let tabUrl = "";
let mySkills = new Set(); // in lower case
let ownNames = []; // as the profile writes them
let myText = ""; // resume and LinkedIn, to tell which skills came from them
const removedSkills = new Set(); // taken off with ×, so the card offers + again
let pendingSkill = null; // waiting for the first-time confirmation
let plusExplained = false;
const PLUS_EXPLAINED_KEY = "plusExplained"; // a plain yes or no, nothing personal
let onScreen = {}; // the run and the quick check now shown, to redraw after +
let onProfile = false; // a profile page offers to save it, not to review it
let shownId = null; // the run on screen, so a new one resets the job buttons

const { askIfApplied, checkApplied, sayApplied, saySkipped } = createJobNotices({ $, send, say, markButtons });

const jobButtons = () => [
  { button: $("apply-job"), action: ACTIONS.APPLY_JOB, label: "Apply", done: "Applying", status: "applying" },
  { button: $("save-job"), action: ACTIONS.SAVE_JOB, label: "Save", done: "Saved", status: "saved" },
  { button: $("skip-job"), action: ACTIONS.SKIP_JOB, label: "Skip", done: "Skipped", status: "skipped" },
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
  const match = run && run.status !== "running" ? run.card.match : null;
  const missing = match ? resumeGaps(match) : [];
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
  ownNames = profile?.skills ?? [];
  mySkills = new Set(ownNames.map((skill) => skill.toLowerCase()));
  myText = `${profile?.resumeText ?? ""}\n${profile?.linkedinText ?? ""}`;
  plusExplained = Boolean(await storage.get(PLUS_EXPLAINED_KEY));
}

function redraw() {
  if (onScreen.quick) showQuick();
  else if (onScreen.run) renderCard($("card"), onScreen.run, skillActions);
}

async function changeSkill(skill, adding) {
  const reply = await send({ action: ACTIONS.SET_SKILL, skill, have: adding, runId: onScreen.run?.id });
  if (!reply.ok) return say(reply.error);
  const name = skill.toLowerCase();
  if (adding) mySkills.add(name);
  else mySkills.delete(name);
  if (adding) removedSkills.delete(name);
  else removedSkills.add(name);
  redraw();
}

const checkAgain = () => $("start-form").requestSubmit();
const showQuick = () =>
  renderQuick($("quick"), onScreen.quick, { onReview: reviewWithAi, onAgain: checkAgain }, skillActions);

const skillActions = {
  ownName: (skill) => ownNames.find((own) => skillKey(own) === skillKey(skill)),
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
  $("saved-when").textContent = `Saved review · ${shortDate(run.savedAt)} · no AI call`;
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
async function ask(action, extra = {}) {
  const pastedText = $("paste-text").value;
  const reply = await send({ action, ...(pastedText && { pastedText }), ...extra });
  $("cut-ask").hidden = !(reply.cut && !reply.ok);
  if (!reply.ok && !reply.cut) say(reply.error);
  if (reply.ok || reply.offerPaste) $("paste-box").hidden = reply.ok && !pastedText;
  if (reply.offerPaste) $("paste-text").focus();
  return reply;
}

async function reviewWithAi(button, extra) {
  if (button) button.disabled = true;
  const reply = await ask("start_run", extra);
  if (button) button.disabled = false;
  if (reply.cut && !reply.ok) {
    renderCutAsk($("cut-ask"), {
      onOpened: () => reviewWithAi(),
      onAsIs: () => reviewWithAi(undefined, { cutOk: true }),
    });
  }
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
  showQuick();
  $("quick").hidden = false;
  offerReview({ rated: false });
});

$("saved-again").addEventListener("click", () => reviewWithAi($("saved-again")));
$("again").addEventListener("click", () => $("start-form").requestSubmit());
$("cancel").addEventListener("click", () => send({ action: ACTIONS.CANCEL_RUN }));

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

$("fill-form").addEventListener("click", async () => {
  $("fill-form").disabled = true;
  const reply = await send({ action: ACTIONS.FORM, step: STEPS.FILL });
  if (reply.ok) return windowBar.done(); // the page shows what happens next
  $("fill-form").disabled = false;
  say(reply.error);
});

// Both buttons are always there, since the guess about the page can be wrong.
// The likelier one is green.
async function offerFill() {
  const {
    found,
    signUp,
    filled,
    total,
    yours = [],
  } = (await send({ action: ACTIONS.FORM, step: STEPS.DETECT })).data ?? {};
  if (!found) return;
  $("fill-form").classList.replace("secondary", "primary");
  $("start").classList.add("secondary");
  if (signUp) $("fill-form").textContent = "Fill my email";
  $("apply-form-note").textContent = `${filled} of ${total} fields are filled.`;
  $("apply-form-note").hidden = !filled;
  $("apply-form-yours").textContent = `Only you can do: ${yours.join(", ")}`;
  $("apply-form-yours").hidden = yours.length === 0;
}

// A browser pop-up, a panel on the page, or a tab of its own.
const windowBar = createWindowBar({ win: window, chromeApi: chrome });
document.documentElement.classList.add(windowBar.view);

$("already-mark").addEventListener("click", async () => {
  const reply = await send({ action: ACTIONS.FORM, step: STEPS.APPLIED_RATED, ...quickJob() });
  if (!reply.ok) return say(reply.error);
  markButtons(null);
  sayApplied({ ...reply.data.saved, appliedAt: new Date().toISOString() });
});

$("closed-mark").addEventListener("click", async () => {
  const undo = $("closed-mark").dataset.closed === "yes";
  // Undo puts the job back as merely rated.
  const what = undo ? { action: ACTIONS.SKIP_JOB, undo: true } : { action: ACTIONS.FORM, step: STEPS.CLOSED_RATED };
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
  const reply = await send({ action: ACTIONS.CAPTURE_LINKEDIN });
  say(reply.ok ? `Saved ${reply.data.characters} characters of your profile. You can close this.` : reply.error);
});

// The tab this copy of Parakh is about. A panel on a page belongs to that page,
// even while another tab is in front, so it must not act for the one in front.
async function ownTab() {
  const named = new URLSearchParams(location.search).get("tab");
  if (named) return Number(named);
  const holding = await chrome.tabs.getCurrent();
  if (holding) return holding.id;
  const [front] = await chrome.tabs.query({ active: true, currentWindow: true });
  return front?.id;
}

// Review this job, pressed in the box on the page: pressed here for them, unless
// the rating on screen is already for that page.
async function reviewIfAsked() {
  const { [REVIEW_ASKED_KEY]: asked } = await chrome.storage.session.get(REVIEW_ASKED_KEY);
  if (asked === undefined || asked !== (await ownTab()) || $("review").hidden) return;
  await chrome.storage.session.remove(REVIEW_ASKED_KEY);
  if (!$("start").hidden) $("start-form").requestSubmit();
}

let updated = false; // a change that arrives before the get_run reply is newer than the reply
chrome.storage.session.onChanged.addListener((changes) => {
  // A panel kept open, or minimized, is not loaded again to find it.
  if (changes[REVIEW_ASKED_KEY]?.newValue !== undefined) void reviewIfAsked();
  if (!changes[RUN_KEY]) return;
  updated = true;
  draw(changes[RUN_KEY].newValue);
});

async function start() {
  if (!(await showGate())) return;
  tabUrl = await openTabUrl();
  void askIfApplied();
  onProfile = parseLinkedInUrl(tabUrl) !== null;
  $("linkedin").hidden = !onProfile;
  $("apply-form").hidden = onProfile;
  if (onProfile) return;
  void offerFill();
  await loadSkills();
  const reply = await send({ action: ACTIONS.GET_RUN });
  if (!reply.ok) return say(reply.error);
  const { run } = reply.data;
  // A page rated before shows that rating again, which costs no model call.
  // A saved one is looked up again, in case the profile has changed since.
  if (run?.status !== "running" && (run?.savedAt || !forThisPage(run))) {
    const saved = await send({ action: ACTIONS.OPEN_SAVED, url: tabUrl });
    if (saved.data?.found) {
      draw((await send({ action: ACTIONS.GET_RUN })).data.run);
      await checkApplied();
      return reviewIfAsked();
    }
  }
  // A finished rating of another page says nothing about this one.
  const elsewhere = run?.status !== "running" && run?.card.job?.url && !forThisPage(run);
  if (!updated) draw(elsewhere ? null : run);
  await checkApplied();
  await reviewIfAsked();
}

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
void start();
