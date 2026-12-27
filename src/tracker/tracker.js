// The tracker page. It reads and changes the saved list directly, through the
// same encrypted storage as everything else.

import { ACTIONS, STEPS } from "../tools/actions.js";
import { APPLICATIONS_KEY, STATUSES, listApplications, removeApplication, setStatus } from "../tools/applications.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderNoPassphrase, renderUnlockForm, resetLink } from "../vault/vault-ui.js";
import { renderBrandBar, showMenu } from "../ui/brand.js";
import { el, withChildren } from "../ui/dom.js";
import { capital, jobRow } from "./job-row.js";
import { summarize } from "./summary.js";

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

let filter = "all";

function stat(name, value) {
  return withChildren(el("div"), el("dt", name), el("dd", String(value)));
}

function filterButton(key, name, count) {
  const button = el("button", `${name} ${count}`, { type: "button", "aria-pressed": String(filter === key) });
  button.addEventListener("click", async () => {
    filter = key;
    await guard(draw);
    $("filters").querySelector('[aria-pressed="true"]').focus();
  });
  return button;
}

function drawList(jobs) {
  const { total, average, counts } = summarize(jobs);
  $("stats").replaceChildren(
    stat("Jobs rated", total),
    stat("Saved", counts.saved),
    stat("Applied", counts.applied),
    stat("Average match", average),
  );
  $("filters").replaceChildren(
    filterButton("all", "All", total),
    ...STATUSES.map((status) => filterButton(status, capital(status), counts[status])),
  );
  const shown = filter === "all" ? jobs : jobs.filter((job) => job.status === filter);
  $("empty").hidden = shown.length > 0;
  $("empty").textContent =
    total === 0 ? "No jobs yet. Review a job and it shows up here." : "No jobs with this status.";
  $("jobs").replaceChildren(...shown.map((job) => jobRow(job, actions)));
}

const notYet = new Set(); // answered on this page, so not asked again on it

const actions = {
  askable: (id) => !notYet.has(id),
  // The worker keeps the answer, so the popup does not ask either.
  onNotYet: async (id) => {
    notYet.add(id);
    await chrome.runtime.sendMessage({ action: ACTIONS.FORM, step: STEPS.APPLIED_ANSWER, jobId: id, applied: false });
    guard(draw);
  },
  onStatus: (id, status) => guard(() => setStatus(storage, id, status, { byYou: true })),
  onRemove: (job) => {
    if (confirm(`Remove ${job.title} from your tracker?`)) guard(() => removeApplication(storage, job.id));
  },
};

async function draw() {
  const status = await vault.status();
  const unlocked = status === "unlocked";
  showMenu($("app-bar"), unlocked);
  $("gate").hidden = unlocked;
  $("content").hidden = !unlocked;
  if (status === "none") renderNoPassphrase($("gate"));
  if (status === "locked") {
    $("jobs").replaceChildren();
    $("stats").replaceChildren();
    renderUnlockForm({ host: $("gate"), vault, onUnlocked: draw });
    $("gate").append(resetLink());
  }
  if (!unlocked) return;
  drawList(await listApplications(storage));
}

renderBrandBar($("app-bar"), { current: "tracker" });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[APPLICATIONS_KEY]) guard(draw);
});

guard(draw);
