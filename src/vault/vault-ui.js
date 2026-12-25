// The unlock form, shared by the settings page and the popup. Built with text
// nodes only. The passphrase goes straight to the vault and is cleared from the
// field afterwards.

import { el, withChildren } from "../ui/dom.js";

export function renderUnlockForm({ host, vault, onUnlocked, onReset = null }) {
  const form = el("form", "", { novalidate: "" });
  const label = el("label", "Passphrase", { for: "unlock-passphrase" });
  const input = el("input", "", { id: "unlock-passphrase", type: "password", autocomplete: "current-password" });
  const button = el("button", "Unlock", { type: "submit" });
  const message = el("p", "", { role: "alert", class: "note" });
  form.append(label, input, button, message);
  const hintText = el("p", "", { class: "note" });
  const showHint = el("button", "Show my hint", { type: "button", class: "link", hidden: "" });
  showHint.addEventListener("click", () => {
    hintText.textContent = `Hint: ${hintText.dataset.hint}`;
    showHint.hidden = true;
  });
  vault.hint().then((hint) => {
    if (!hint) return;
    hintText.dataset.hint = hint;
    showHint.hidden = false;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const result = await vault.unlock(input.value);
    input.value = "";
    if (!result.ok) return void (message.textContent = result.error);
    onUnlocked();
  });

  host.replaceChildren(el("h2", "Parakh is locked"), form, showHint, hintText);
  if (onReset) {
    const reset = el("button", "Forgot it? Reset Parakh", { type: "button", class: "link" });
    reset.addEventListener("click", async () => {
      if (!confirm("Reset Parakh? This erases your saved resume, profile and saved jobs. It cannot be undone.")) return;
      await vault.reset();
      onReset();
    });
    host.append(reset);
  }
  input.focus();
}

const SETTINGS_URL = "../settings/settings.html";

const toSettings = (text, className) => el("a", text, { href: SETTINGS_URL, target: "_blank", class: className });

// With the menu hidden, these are the ways to settings from a locked page.
export function renderNoPassphrase(host) {
  host.replaceChildren(
    el("p", "Create a passphrase in settings to get started."),
    toSettings("Create passphrase", "button primary"),
  );
}

export const resetLink = () => withChildren(el("p"), toSettings("Forgot it? Reset in settings", "link"));
