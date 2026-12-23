// The unlock form, shared by the settings page and the popup. Built with text
// nodes only. The passphrase goes straight to the vault and is cleared from the
// field afterwards.

function el(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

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
      if (!confirm("Reset Parakh? This erases your saved resume, profile, saved jobs and OpenAI key. It cannot be undone.")) return;
      await vault.reset();
      onReset();
    });
    host.append(reset);
  }
  input.focus();
}
