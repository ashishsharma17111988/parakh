// The tracker page. It reads and changes the saved list directly, through the
// same encrypted storage as everything else.

import { APPLICATIONS_KEY, listApplications, removeApplication, setStatus } from "../tools/applications.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderUnlockForm } from "../vault/vault-ui.js";
import { el } from "../ui/dom.js";
import { jobRow } from "./job-row.js";

const { storage, vault } = createProtectedStorage(chrome);
const $ = (id) => document.getElementById(id);

// Every read and change goes through here, so an idle lock brings the unlock screen back.
async function guard(action) {
  try {
    await action();
  } catch (error) {
    if (error?.code !== "vault_locked") throw error;
    await draw();
  }
}

const actions = {
  onStatus: (id, status) => guard(() => setStatus(storage, id, status)),
  onRemove: (job) => {
    if (confirm(`Remove ${job.title} from your tracker?`)) guard(() => removeApplication(storage, job.id));
  },
};

async function draw() {
  const status = await vault.status();
  const unlocked = status === "unlocked";
  $("gate").hidden = unlocked;
  $("content").hidden = !unlocked;
  if (status === "none") $("gate").replaceChildren(el("p", "Create a passphrase in settings to get started."));
  if (status === "locked") {
    $("jobs").replaceChildren();
    renderUnlockForm({ host: $("gate"), vault, onUnlocked: draw });
  }
  if (!unlocked) return;
  const jobs = await listApplications(storage);
  $("empty").hidden = jobs.length > 0;
  $("jobs").replaceChildren(...jobs.map((job) => jobRow(job, actions)));
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[APPLICATIONS_KEY]) guard(draw);
});

guard(draw);
