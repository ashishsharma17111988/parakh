// The popup. It starts and cancels reviews and draws the record the worker
// keeps in session storage. It holds no review state of its own, so closing
// and reopening it loses nothing.

import { RUN_KEY } from "../agent/run-view.js";
import { parseLinkedInUrl } from "../settings/profile-form.js";
import { el } from "../ui/dom.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderUnlockForm } from "../vault/vault-ui.js";
import { renderCard, renderSteps, statusText } from "./review-view.js";

const { vault } = createProtectedStorage(chrome);
const $ = (id) => document.getElementById(id);

async function send(message) {
  const reply = await chrome.runtime.sendMessage(message).catch(() => null);
  if (reply?.locked) await showGate();
  return reply ?? { ok: false, error: "The background worker did not answer. Close Parakh and open it again." };
}

function say(text) {
  $("status").textContent = text;
}

function draw(run) {
  const running = run?.status === "running";
  $("start-form").hidden = running;
  $("cancel").hidden = !running;
  $("chain").hidden = !run;
  $("card").hidden = !run;
  if (!run) return;
  $("start").textContent = "Review this job again";
  if ($("status").textContent !== statusText(run)) say(statusText(run));
  renderCard($("card"), run);
  renderSteps($("steps"), run.steps);
}

// Shows the passphrase screen when needed. Returns true once Parakh is unlocked.
async function showGate() {
  const status = await vault.status();
  const gate = $("gate");
  gate.hidden = status === "unlocked";
  $("review").hidden = status !== "unlocked";
  if (status === "none") gate.replaceChildren(el("p", "Create a passphrase in settings to get started."));
  if (status === "locked") {
    const host = el("div");
    gate.replaceChildren(host, el("p", "Locks again after 30 minutes without use, or when the browser closes.", { class: "note" }));
    renderUnlockForm({ host, vault, onUnlocked: start });
  }
  return status === "unlocked";
}

async function onLinkedInProfile() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return parseLinkedInUrl(tab?.url ?? "") !== null;
}

$("start-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const pasting = !$("paste-box").hidden;
  $("start").disabled = true;
  const reply = await send({ action: "start_run", ...(pasting && { pastedText: $("paste-text").value }) });
  $("start").disabled = false;
  if (!reply.ok) say(reply.error);
});

$("paste-toggle").addEventListener("click", () => {
  const open = $("paste-box").hidden;
  $("paste-box").hidden = !open;
  $("paste-toggle").setAttribute("aria-expanded", String(open));
  $("paste-toggle").textContent = open ? "Read the open page instead" : "Paste the job text instead";
  if (open) $("paste-text").focus();
});

$("cancel").addEventListener("click", () => send({ action: "cancel_run" }));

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
  $("linkedin").hidden = !(await onLinkedInProfile());
  const reply = await send({ action: "get_run" });
  if (!reply.ok) say(reply.error);
  else if (!updated) draw(reply.data.run);
}

start();
