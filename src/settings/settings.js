// Settings page wiring. The rules live in profile-form.js and the readers;
// this file only connects them to the page. It never reads the key back.

import { createPermissions } from "../ports/permissions.js";
import { readResumeFile } from "../resume/read-resume-file.js";
import { PROFILE_KEY, normalizeProfile } from "../tools/profile.js";
import { MIN_PASSPHRASE_LENGTH } from "../vault/vault.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderUnlockForm } from "../vault/vault-ui.js";
import { formToProfile, parseLinkedInUrl, profileToForm } from "./profile-form.js";

const $ = (id) => document.getElementById(id);
const { storage, vault } = createProtectedStorage(chrome);
const permissions = createPermissions(chrome);
async function send(message) {
  const reply = await chrome.runtime.sendMessage(message).catch(() => ({ ok: false, error: "The background worker did not answer. Reload the extension and try again." }));
  if (reply.locked) await refresh();
  return reply;
}
const modeBoxes = () => [...document.querySelectorAll('input[name="mode"]')];

function say(id, text) {
  $(id).textContent = text;
}

// The passphrase screen decides what the page shows. If the vault locks while
// the page is open (idle limit), the next action brings the unlock screen back.
async function refresh() {
  const status = await vault.status();
  $("gate").hidden = status === "unlocked";
  $("content").hidden = status !== "unlocked";
  $("setup-form").hidden = status !== "none";
  $("unlock-host").hidden = status !== "locked";
  if (status === "locked") renderUnlockForm({ host: $("unlock-host"), vault, onUnlocked: start, onReset: refresh });
  if (status === "none") $("setup-pass").focus();
  return status;
}

const guard = (action) => async (...args) => {
  try {
    await action(...args);
  } catch (error) {
    if (error?.code !== "vault_locked") throw error;
    await refresh();
  }
};

async function showKeyStatus() {
  const reply = await send({ action: "key_status" });
  say("key-status", reply.ok ? (reply.data.saved ? "A key is saved." : "No key saved yet.") : reply.error);
  $("key-remove").hidden = !(reply.ok && reply.data.saved);
}

async function showPermission() {
  const granted = await permissions.has();
  say("allow-status", granted ? "Parakh can contact OpenAI." : "Chrome will ask once for permission to reach api.openai.com.");
  $("allow").hidden = granted;
}

function fillForm(profile) {
  const form = profileToForm(profile);
  $("resume-text").value = form.resumeText;
  $("linkedin-text").value = form.linkedinText;
  $("linkedin-url").value = form.linkedinUrl;
  $("skills").value = form.skills;
  $("locations").value = form.locations;
  $("notice").value = form.noticeDays;
  for (const box of modeBoxes()) box.checked = form.workModes.includes(box.value);
  say("linkedin-status", form.linkedinText ? `LinkedIn profile text is saved (${form.linkedinText.length} characters).` : "No LinkedIn text saved yet.");
}

function readForm() {
  return {
    resumeText: $("resume-text").value,
    linkedinText: $("linkedin-text").value,
    linkedinUrl: $("linkedin-url").value,
    skills: $("skills").value,
    locations: $("locations").value,
    workModes: modeBoxes().filter((box) => box.checked).map((box) => box.value),
    noticeDays: $("notice").value,
  };
}

async function loadProfile() {
  fillForm(normalizeProfile(await storage.get(PROFILE_KEY)));
}

$("key-save").addEventListener("click", guard(async () => {
  const reply = await send({ action: "save_key", key: $("key").value });
  $("key").value = "";
  if (!reply.ok) say("key-status", reply.error);
  else await showKeyStatus();
}));

$("key-remove").addEventListener("click", guard(async () => {
  await send({ action: "remove_key" });
  await showKeyStatus();
}));

$("allow").addEventListener("click", async () => {
  const granted = await permissions.request();
  if (!granted) say("allow-status", "Permission was not given. Parakh cannot review jobs until you allow it.");
  else await showPermission();
});

$("resume-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  say("file-status", "Reading the file...");
  const result = await readResumeFile(file);
  if (!result.ok) return say("file-status", result.error);
  $("resume-text").value = result.text;
  say("file-status", `Read ${result.text.length} characters from ${file.name}. Check the text below, then press Save profile.`);
});

$("linkedin-open").addEventListener("click", () => {
  const url = parseLinkedInUrl($("linkedin-url").value);
  if (!url) return say("linkedin-status", "The address should look like https://www.linkedin.com/in/your-name");
  $("linkedin-url").value = url;
  say("linkedin-status", "Opened in a new tab. Next, click the Parakh icon in the toolbar on that tab and press Use this page as my LinkedIn profile.");
  chrome.tabs.create({ url });
});

$("profile-form").addEventListener("submit", guard(async (event) => {
  event.preventDefault();
  const list = $("errors");
  list.replaceChildren();
  const result = formToProfile(readForm());
  if (!result.ok) {
    for (const error of result.errors) {
      const item = document.createElement("li");
      item.textContent = error;
      list.append(item);
    }
    return say("profile-status", "");
  }
  await storage.set(PROFILE_KEY, result.profile);
  say("profile-status", "Profile saved on this computer.");
}));

$("setup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const first = $("setup-pass").value;
  if (first !== $("setup-again").value) return say("setup-status", "The two passphrases do not match.");
  if (first.length < MIN_PASSPHRASE_LENGTH) return say("setup-status", `Use at least ${MIN_PASSPHRASE_LENGTH} characters. A few random words joined together works well.`);
  const result = await vault.create(first, $("setup-hint").value);
  $("setup-pass").value = $("setup-again").value = "";
  if (!result.ok) return say("setup-status", result.error);
  await storage.sealExisting();
  say("setup-status", "");
  await start();
});

$("change-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const result = await vault.change($("change-old").value, $("change-new").value, $("change-hint").value);
  $("change-old").value = $("change-new").value = "";
  say("change-status", result.ok ? "Passphrase changed." : result.error);
});

$("lock-now").addEventListener("click", async () => {
  await vault.lock();
  await refresh();
});

// A profile saved from the popup (LinkedIn capture) shows up without a reload.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[PROFILE_KEY]) guard(loadProfile)();
});

async function start() {
  if ((await refresh()) !== "unlocked") return;
  await Promise.all([showKeyStatus(), showPermission(), guard(loadProfile)()]);
}

start();
