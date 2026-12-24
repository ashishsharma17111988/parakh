// The trace page, for checking how a rating was made. It reads the same record
// the popup draws from. It changes nothing.

import { RUN_KEY } from "../agent/run-view.js";
import { createStorage } from "../ports/storage.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderSteps } from "./trace-view.js";

const { vault } = createProtectedStorage(chrome);
const store = createStorage(chrome.storage.session);

function describe(run) {
  if (!run) return "No review has run since the browser was opened.";
  return `Status: ${run.status}${run.error ? `. ${run.error}` : ""}`;
}

async function draw() {
  const unlocked = (await vault.status()) === "unlocked";
  const run = unlocked ? await store.get(RUN_KEY) : null;
  document.getElementById("status").textContent = unlocked
    ? describe(run)
    : "Parakh is locked. Unlock it in settings, then reload this page.";
  renderSteps(document.getElementById("steps"), run?.steps ?? []);
}

chrome.storage.session.onChanged.addListener((changes) => {
  if (changes[RUN_KEY]) draw();
});

draw();
