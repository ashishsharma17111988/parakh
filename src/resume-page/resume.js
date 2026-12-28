// The resume page: one rated job, its missing skills, and the lines drafted for
// them. Drafts live only while the page is open. Jobs come from the tracker.

import { ACTIONS } from "../tools/actions.js";
import { listApplications } from "../tools/applications.js";
import { listSkillNotes, removeSkillNote } from "../tools/skill-notes.js";
import { describeJob } from "../tracker/job-row.js";
import { renderBrandBar, showMenu } from "../ui/brand.js";
import { el, withChildren } from "../ui/dom.js";
import { scoreRing } from "../ui/score-ring.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderNoPassphrase, renderUnlockForm, resetLink } from "../vault/vault-ui.js";
import { skillCard } from "./skill-card.js";

const { storage, vault } = createProtectedStorage(chrome);
const $ = (id) => document.getElementById(id);
const drafts = new Map(); // skill -> { line, employer }, for the job on screen
let jobs = [];

async function send(message) {
  const reply = await chrome.runtime.sendMessage(message).catch(() => null);
  if (reply?.locked) await load();
  return reply ?? { ok: false, error: "The background worker did not answer. Reload this page." };
}

function drawLines(total) {
  const lines = [...drafts.values()];
  $("line-count").textContent = `${lines.length} of ${total} missing skills`;
  $("lines").replaceChildren(
    ...lines.map(({ line, employer }) => withChildren(el("li"), el("strong", employer), line)),
  );
  $("copy-all").hidden = lines.length === 0;
  $("copy-all").textContent = "Copy all lines";
}

async function show(job) {
  const notes = await listSkillNotes(storage);
  drafts.clear();
  const skills = [
    ...(job.matchedSkills ?? []).map((skill) => el("li", skill, { class: "tag good" })),
    // One the person added is already shown green.
    ...job.missingSkills
      .filter(({ skill }) => !job.matchedSkills?.includes(skill))
      .map(({ skill }) => el("li", skill, { class: "tag low" })),
  ];
  $("job-summary").replaceChildren(
    scoreRing(job.score),
    withChildren(
      el("div"),
      el("p", job.title, { class: "title" }),
      el("p", describeJob(job), { class: "note" }),
      withChildren(el("ul", "", { class: "tags" }), ...skills),
    ),
  );
  const actions = {
    draft: (skill, done) => send({ action: ACTIONS.SUGGEST_LINE, jobId: job.id, skill, done }),
    forget: (skill) => removeSkillNote(storage, skill),
    onDrafted: (skill, data) => {
      if (data) drafts.set(skill, data);
      else drafts.delete(skill);
      drawLines(job.missingSkills.length);
    },
  };
  const card = (item, index) =>
    skillCard(item, index, { ...actions, note: notes.find((note) => note.skill === item.skill) });
  $("skills").replaceChildren(...job.missingSkills.map(card));
  drawLines(job.missingSkills.length);
}

async function load() {
  const status = await vault.status();
  const unlocked = status === "unlocked";
  showMenu($("app-bar"), unlocked);
  $("gate").hidden = unlocked;
  $("content").hidden = !unlocked;
  if (status === "none") renderNoPassphrase($("gate"));
  if (status === "locked") {
    renderUnlockForm({ host: $("gate"), vault, onUnlocked: load });
    $("gate").append(resetLink());
  }
  if (!unlocked) return;

  jobs = (await listApplications(storage))
    .filter((job) => job.missingSkills?.length)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  $("empty").hidden = jobs.length > 0;
  $("work").hidden = jobs.length === 0;
  if (jobs.length === 0) return;
  // The job asked for, or the one rated last.
  const wanted = new URLSearchParams(location.search).get("job");
  const job = jobs.find((entry) => entry.id === wanted) ?? jobs[0];
  $("job-pick").replaceChildren(
    ...jobs.map((entry) =>
      el("option", entry.company ? `${entry.title}, ${entry.company}` : entry.title, { value: entry.id }),
    ),
  );
  $("job-pick").value = job.id;
  await show(job);
}

$("job-pick").addEventListener("change", () => show(jobs.find((job) => job.id === $("job-pick").value)));
$("copy-all").addEventListener("click", async () => {
  await navigator.clipboard.writeText([...drafts.values()].map((draft) => draft.line).join("\n"));
  $("copy-all").textContent = "Copied";
});

renderBrandBar($("app-bar"), { current: "resume" });
load();
