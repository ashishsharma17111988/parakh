// The popup. It starts and cancels reviews and draws the record the worker
// keeps in session storage. It holds no review state of its own, so closing
// and reopening it loses nothing.

import { RUN_KEY } from "../agent/run-view.js";
import { parseLinkedInUrl } from "../settings/profile-form.js";
import { cleanUrl } from "../tools/applications.js";
import { renderBrandBar, showMenu } from "../ui/brand.js";
import { el } from "../ui/dom.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderNoPassphrase, renderUnlockForm, resetLink } from "../vault/vault-ui.js";
import { renderQuick } from "./quick-view.js";
import { renderCard, statusText } from "./review-view.js";

const { vault } = createProtectedStorage(chrome);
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
let onProfile = false; // a profile page offers to save it, not to review it
let shownId = null; // the run on screen, so a new one resets the job buttons

const jobButtons = () => [
  { button: $("apply-job"), action: "apply_job", label: "Apply", done: "Applying", status: "applying" },
  { button: $("save-job"), action: "save_job", label: "Save", done: "Saved", status: "saved" },
  { button: $("skip-job"), action: "skip_job", label: "Skip", done: "Skipped", status: "skipped" },
];

// Shows which of the three the job ended up as.
function markButtons(status) {
  for (const choice of jobButtons()) {
    choice.button.disabled = choice.status === status;
    choice.button.textContent = choice.status === status ? choice.done : choice.label;
  }
}

function showActions(run) {
  $("job-actions").hidden = run?.status === "running" || !run?.card.match;
  if (run?.id === shownId) return;
  shownId = run?.id ?? null;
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
  for (const id of ["spinner", "busy-note", "cancel"]) $(id).hidden = !busy;
}

// One main button at a time. "Review this job" steps back to a small link once
// the rating on screen is for the page in front.
function offerReview({ rated }) {
  const pasting = !$("paste-box").hidden;
  $("start").hidden = !pasting && (rated || !$("quick").hidden);
  $("again").hidden = pasting || !rated;
}

function draw(run) {
  if (onProfile) return;
  $("quick").hidden = true; // the AI review takes over from the free check
  showActions(run);
  showImprove(run);
  const running = run?.status === "running";
  $("start-form").hidden = running;
  showBusy(running);
  $("card").hidden = !run;
  if (run) {
    if ($("status").textContent !== statusText(run)) say(statusText(run));
    // The card says it is finished, so the line is only for screen readers.
    $("status").classList.toggle("sr-only", run.status === "done");
    renderCard($("card"), run);
  }
  const url = run?.card.job?.url;
  offerReview({ rated: Boolean(url) && !$("card").hidden && cleanUrl(url) === cleanUrl(tabUrl) });
}

// Shows the passphrase screen when needed. Returns true once Parakh is unlocked.
async function showGate() {
  const status = await vault.status();
  const gate = $("gate");
  gate.hidden = status === "unlocked";
  $("review").hidden = status !== "unlocked";
  showMenu($("app-bar"), status === "unlocked");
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
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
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
  for (const id of ["card", "job-actions", "improve"]) $(id).hidden = true;
  say("");
  renderQuick($("quick"), reply.data, reviewWithAi);
  $("quick").hidden = false;
  offerReview({ rated: false });
});

$("again").addEventListener("click", () => $("start-form").requestSubmit());
$("cancel").addEventListener("click", () => send({ action: "cancel_run" }));

for (const { button, action } of jobButtons()) {
  button.addEventListener("click", async () => {
    button.disabled = true;
    const reply = await send({ action });
    if (!reply.ok) {
      button.disabled = false;
      say(reply.error);
      return;
    }
    markButtons(reply.data.saved.status);
    if (action === "apply_job") await showPosting(reply.data.saved.url);
  });
}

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
  onProfile = parseLinkedInUrl(tabUrl) !== null;
  $("linkedin").hidden = !onProfile;
  $("start-form").hidden = onProfile;
  if (onProfile) return;
  const reply = await send({ action: "get_run" });
  if (!reply.ok) say(reply.error);
  else if (!updated) draw(reply.data.run);
}

renderBrandBar($("app-bar"), { popup: true });
start();
