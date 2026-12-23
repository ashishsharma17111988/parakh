// Placeholder popup until iteration 5. It shows that the worker is alive and
// offers the one action that already exists: saving the user's LinkedIn
// profile page. The full interface comes with the approved mockup.

import { parseLinkedInUrl } from "../settings/profile-form.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderUnlockForm } from "../vault/vault-ui.js";

const { vault } = createProtectedStorage(chrome);

const app = () => document.getElementById("app");

function el(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

async function ping() {
  try {
    const reply = await chrome.runtime.sendMessage({ action: "ping" });
    return reply && reply.ok ? "Ready" : "The background worker did not answer.";
  } catch {
    return "The background worker did not answer.";
  }
}

async function onLinkedInProfile() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return parseLinkedInUrl(tab?.url ?? "") !== null;
}

function captureControls() {
  const button = el("button", "Use this page as my LinkedIn profile", { type: "button" });
  const status = el("p", "", { role: "status" });
  button.addEventListener("click", async () => {
    status.textContent = "Reading the page...";
    const reply = await chrome.runtime.sendMessage({ action: "capture_linkedin" }).catch(() => null);
    status.textContent = !reply ? "The background worker did not answer."
      : reply.ok ? `Saved ${reply.data.characters} characters of your profile. You can close this.`
      : reply.error;
  });
  return [button, status];
}

async function render() {
  const { version } = chrome.runtime.getManifest();
  const settings = el("a", "Settings", { href: "../settings/settings.html", target: "_blank" });
  const status = await vault.status();

  if (status === "locked") {
    const host = el("div", "");
    app().replaceChildren(el("h1", "Parakh"), host, el("p", "Locks again after 30 minutes without use, or when the browser closes.", { class: "note" }), settings);
    return renderUnlockForm({ host, vault, onUnlocked: render });
  }
  if (status === "none") {
    return app().replaceChildren(el("h1", "Parakh"), el("p", "Create a passphrase in settings to get started."), settings);
  }

  const children = [el("h1", "Parakh"), el("p", `Version ${version}`), el("p", await ping())];
  if (await onLinkedInProfile()) children.push(...captureControls());
  app().replaceChildren(...children, settings);
}

render();
