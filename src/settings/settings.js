// Settings page wiring. The rules live in profile-form.js and the readers;
// this file only connects them to the page.

import { createAgent, ENGINE } from "../ports/agent.js";
import { readResumeFile } from "../resume/read-resume-file.js";
import { keepResume, readKeptResume, removeKeptResume } from "../tools/resume-file.js";
import { renderBrandBar, showMenu } from "../ui/brand.js";
import { button, el, withChildren } from "../ui/dom.js";
import { APPLICATIONS_KEY, listApplications } from "../tools/applications.js";
import {
  MAX_LINKEDIN_CHARS,
  PROFILE_KEY,
  SKILL_MERGES_KEY,
  experienceText,
  hasExperience,
  normalizeProfile,
  readMerges,
  tidySkills,
} from "../tools/profile.js";
import { SKILL_NOTES_KEY, listSkillNotes, removeSkillNote } from "../tools/skill-notes.js";
import { readSaved, SAVED_ANSWERS_KEY, tidySaved, writeSaved } from "../tools/answer-bank.js";
import {
  DETAILS_KEY,
  isApproved,
  DRAFT_KEY,
  mergeDraft,
  normalizeDetails,
  readDetails,
  readDraft,
  saveDetails,
  saveDraft,
} from "../tools/details.js";
import { modelField } from "../tools/model-choice.js";
import { createModelForm } from "./model-form.js";
import { MODEL_KEY, readModelChoice } from "../tools/model-choice.js";
import { MIN_PASSPHRASE_LENGTH } from "../vault/vault.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderUnlockForm } from "../vault/vault-ui.js";
import { offerUndo, readDetailsForm, renderDetails } from "./details-view.js";
import { readAnswersForm, renderAnswers } from "./answers-view.js";
import { GUIDE_HIDDEN_KEY, guideSteps, sourceName } from "./guide.js";
import { renderGuide } from "./guide-view.js";
import { pageFromHash, pageTitle, showPages } from "./pages.js";
import { formToProfile, parseLinkedInUrl, profileToForm } from "./profile-form.js";
import { createSkillsView } from "./skills-view.js";
import { createSkillsSource, DETAILS_SOURCE_KEY } from "../tools/skills-source.js";
import { createAboutTabs } from "./about-tabs.js";
import { keepEngineParts } from "./engine-parts.js";
import { createLocationsView } from "./locations-view.js";
import { createRefineView } from "./refine-view.js";
import { askToFollow, createFollowView } from "../ui/follow-view.js";
import { summaries } from "./summaries.js";

const $ = (id) => document.getElementById(id);
const { storage, vault } = createProtectedStorage(chrome);
const server = createAgent();
keepEngineParts(document, ENGINE);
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
  $("lock-now").hidden = status !== "unlocked";
  showMenu($("app-bar"), status === "unlocked");
  $("setup-form").hidden = status !== "none";
  $("unlock-host").hidden = status !== "locked";
  if (status === "locked") renderUnlockForm({ host: $("unlock-host"), vault, onUnlocked: start, onReset: refresh });
  if (status === "none") $("setup-pass").focus();
  return status;
}

const guard =
  (action) =>
  async (...args) => {
    try {
      await action(...args);
    } catch (error) {
      if (error?.code !== "vault_locked") throw error;
      await refresh();
    }
  };

const skillsView = createSkillsView({ storage, server, guard });
const skillsSource = createSkillsSource(storage);
const detailsSource = createSkillsSource(storage, DETAILS_SOURCE_KEY);
const locationsView = createLocationsView();
createAboutTabs($("about-tabs"));
createFollowView();
const backToList = () => (location.hash = ""); // the rows there show what was saved
const { loadModel } = createModelForm({
  $,
  say,
  storage,
  server,
  guard,
  backToList,
  engine: ENGINE,
  origin: location.origin,
});

function fillForm(profile) {
  const form = profileToForm(profile);
  $("resume-text").value = form.resumeText;
  $("linkedin-text").value = form.linkedinText;
  $("linkedin-url").value = form.linkedinUrl;
  locationsView.set(form.locations);
  $("notice").value = form.noticeDays;
  for (const box of modeBoxes()) box.checked = form.workModes.includes(box.value);
  say(
    "linkedin-status",
    form.linkedinText
      ? `LinkedIn profile text is saved (${form.linkedinText.length} characters).`
      : "No LinkedIn text saved yet.",
  );
}

function readForm() {
  return {
    resumeText: $("resume-text").value,
    linkedinText: $("linkedin-text").value,
    linkedinUrl: $("linkedin-url").value,
    skills: savedSkills.join(", "),
    locations: locationsView.text(),
    workModes: modeBoxes()
      .filter((box) => box.checked)
      .map((box) => box.value),
    noticeDays: $("notice").value,
  };
}

let savedSkills = []; // the chips are saved as they change, not with the form
let shownForm = null; // what the form was last filled with, apart from skills

async function loadProfile() {
  const profile = normalizeProfile(await storage.get(PROFILE_KEY));
  savedSkills = profile?.skills ?? [];
  skillsView.render(savedSkills);
  // Adding or removing a skill must not wipe what is being typed elsewhere.
  const form = JSON.stringify({ ...profileToForm(profile), skills: "" });
  if (form !== shownForm) fillForm(profile);
  shownForm = form;
  // After the form is filled, so that waiting here cannot wipe what is typed.
  skillsView.render(savedSkills, (await readMerges(storage)).also);
  skillsView.tidied(await tidySkills(storage));
  // Also catches a LinkedIn profile saved from the popup while this page was closed.
  if (await skillsSource.isNew(experienceText(profile))) skillsView.find();
}

async function loadNotes() {
  const notes = await listSkillNotes(storage);
  $("notes-empty").hidden = notes.length > 0;
  $("notes").replaceChildren(
    ...notes.map(({ skill, done }) => {
      const remove = button(
        "Delete",
        guard(() => removeSkillNote(storage, skill)),
        { "aria-label": `Delete what you wrote about ${skill}` },
      );
      return withChildren(el("li"), withChildren(el("span"), el("strong", `${skill}: `), done), remove);
    }),
  );
}

const approvedDetails = async () => {
  const saved = await readDetails(storage);
  return isApproved(saved) ? saved : null;
};

async function loadSummaries() {
  const saved = {
    profile: normalizeProfile(await storage.get(PROFILE_KEY)),
    choice: await readModelChoice(storage),
    details: await approvedDetails(),
    saved: await readSaved(storage),
  };
  const lines = summaries({ ...saved, notes: await listSkillNotes(storage) });
  for (const [page, line] of Object.entries(lines)) say(`sum-${page}`, line);

  const guide = guideSteps({ ...saved, gathering, reviewed: (await listApplications(storage)).length > 0 });
  renderGuide($("guide"), guide);
  const hidden = Boolean(await storage.get(GUIDE_HIDDEN_KEY));
  $("guide").hidden = guide.next === -1 || hidden;
  $("guide-show").hidden = guide.next === -1 || !hidden;
}

// The list redraws itself when this is saved (the storage listener below).
$("guide-hide").addEventListener("click", () => storage.set(GUIDE_HIDDEN_KEY, true));
$("guide-show").addEventListener("click", () => storage.set(GUIDE_HIDDEN_KEY, false));

// Details are drafted as soon as there is a new resume or LinkedIn text, so they
// are waiting when the person looks. Once approved they are never redrafted.
let gathering = false;
let visited = false; // a failed draft is tried again once, on opening Your details

// One settings tab at a time, so two open tabs never ask the model twice.
const gatherDetails = (options) => navigator.locks.request("parakh-details", () => draftIfNew(options));

async function draftIfNew({ visit = false } = {}) {
  if (isApproved(await readDetails(storage))) return;
  const profile = normalizeProfile(await storage.get(PROFILE_KEY));
  const changed = await detailsSource.isNew(experienceText(profile));
  const retry = visit && !visited && !(await readDraft(storage));
  visited ||= visit;
  if (!hasExperience(profile) || !(changed || retry)) return;
  gathering = true;
  try {
    await storage.remove(DRAFT_KEY); // what it was drafted from has changed
    await loadDetails(); // shows where each field comes from before the draft lands
    await loadSummaries();
    if (await draftDetails(`Gathering your details from ${sourceName(profile)}.`))
      await saveDraft(storage, readDetailsForm($("details-fields")));
  } finally {
    gathering = false;
    await loadSummaries();
  }
}

const draftOnVisit = async () => {
  if (location.hash === "#details") await gatherDetails({ visit: true });
};

async function loadDetails() {
  const saved = await readDetails(storage);
  renderDetails(
    $("details-fields"),
    isApproved(saved) ? saved : mergeDraft(saved ?? {}, (await readDraft(storage)) ?? {}),
    normalizeProfile(await storage.get(PROFILE_KEY)),
  );
}

async function loadAnswers() {
  await tidySaved(storage);
  const saved = await readSaved(storage);
  $("answers-empty").hidden = saved.length > 0;
  renderAnswers($("answers-list"), saved);
}

const refine = createRefineView({
  status: $("details-status"),
  approve: $("details-form").querySelector("button[type=submit]"),
});

async function draftDetails(doing) {
  const profile = normalizeProfile(await storage.get(PROFILE_KEY));
  refine.reset();
  if (!profile) return say("details-status", "Save your resume first.");
  $("details-draft").disabled = true;
  say("details-status", `${doing} A local model can take a minute.`);
  try {
    const sent = readDetailsForm($("details-fields"));
    const { answers } = normalizeDetails(sent);
    const draft = await server.draftDetails({ profile, answers, ...(await modelField(storage)) });
    renderDetails($("details-fields"), mergeDraft(readDetailsForm($("details-fields")), draft, sent), profile);
    offerUndo($("details-fields"), sent.answers);
    say("details-status", "Check these, then press Approve and save.");
    return true;
  } catch (error) {
    say("details-status", error.message);
  } finally {
    $("details-draft").disabled = false;
  }
}

function showPage() {
  const page = pageFromHash(location.hash);
  showPages(document.querySelector("main"), page);
  say("page-title", pageTitle(page));
  window.scrollTo(0, 0);
  if (!$("content").hidden) guard(draftOnVisit)();
}
window.addEventListener("hashchange", showPage);

async function loadKeptResume() {
  const file = await readKeptResume(storage);
  $("resume-kept").hidden = !file;
  $("resume-kept").querySelector("span").textContent = file
    ? `${file.name} is kept, encrypted, to attach to application forms.`
    : "";
}

$("resume-remove").addEventListener(
  "click",
  guard(async () => {
    await removeKeptResume(storage);
    await loadKeptResume();
    say("file-status", "The file is removed. The resume text stays.");
  }),
);

// Gives the picked file and its text, or null once the status line says why not.
async function pickedFile(event, statusId) {
  const file = event.target.files[0];
  if (!file) return null;
  say(statusId, "Reading the file...");
  const result = await readResumeFile(file);
  if (result.ok) return { file, text: result.text };
  say(statusId, result.error);
  return null;
}

async function takeResume(event) {
  const picked = await pickedFile(event, "file-status");
  if (!picked) return;
  const { file, text } = picked;
  const kept = await keepResume(storage, file);
  await loadKeptResume();
  // The text and the line about it appear together, so a late line cannot replace a newer one.
  $("resume-text").value = text;
  const tooBig = kept ? "" : " The file is over 3 MB, so only its text is kept.";
  say(
    "file-status",
    `Read ${text.length} characters from ${file.name}. Check the text below, then press Save profile.${tooBig}`,
  );
}

$("resume-file").addEventListener("change", guard(takeResume));

$("linkedin-pdf").addEventListener("change", async (event) => {
  const picked = await pickedFile(event, "linkedin-pdf-status");
  if (!picked) return;
  $("linkedin-text").value = picked.text.slice(0, MAX_LINKEDIN_CHARS);
  say("linkedin-pdf-status", `Read ${picked.file.name}. Check the text below, then press Save profile.`);
});

$("linkedin-open").addEventListener("click", () => {
  const url = parseLinkedInUrl($("linkedin-url").value);
  if (!url) return say("linkedin-open-status", "The address should look like https://www.linkedin.com/in/your-name");
  $("linkedin-url").value = url;
  say(
    "linkedin-open-status",
    "Opened in a new tab. Next, click the Parakh icon in the toolbar on that tab and press Use this page as my LinkedIn profile.",
  );
  chrome.tabs.create({ url });
});

$("profile-form").addEventListener(
  "submit",
  guard(async (event) => {
    event.preventDefault();
    const list = $("errors");
    list.replaceChildren();
    const result = formToProfile(readForm());
    if (!result.ok) {
      list.append(...result.errors.map((error) => el("li", error)));
      return say("profile-status", "");
    }
    await storage.set(PROFILE_KEY, result.profile);
    say("profile-status", "");
    backToList();
  }),
);

$("details-draft").addEventListener(
  "click",
  guard(async () => {
    let worked = false;
    refine.start();
    try {
      worked = await draftDetails("Refining with AI.");
    } finally {
      refine.finish(worked);
    }
  }),
);

$("answers-form").addEventListener(
  "submit",
  guard(async (event) => {
    event.preventDefault();
    await writeSaved(storage, readAnswersForm($("answers-list")));
    backToList();
  }),
);

$("details-form").addEventListener(
  "submit",
  guard(async (event) => {
    event.preventDefault();
    await saveDetails(storage, readDetailsForm($("details-fields")));
    await loadDetails();
    say("details-status", "");
    refine.reset();
    backToList();
  }),
);

$("setup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const first = $("setup-pass").value;
  if (first !== $("setup-again").value) return say("setup-status", "The two passphrases do not match.");
  if (first.length < MIN_PASSPHRASE_LENGTH)
    return say(
      "setup-status",
      `Use at least ${MIN_PASSPHRASE_LENGTH} characters. A few random words joined together works well.`,
    );
  void askToFollow(); // not awaited: setup goes on while the browser's prompt is open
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
  if (area === "local" && changes[PROFILE_KEY]) guard(loadProfile)().then(guard(gatherDetails));
  if (area === "local" && changes[DRAFT_KEY] && !gathering) guard(loadDetails)(); // drafted in another tab
  if (area === "local" && changes[SKILL_NOTES_KEY]) guard(loadNotes)();
  if (area === "local" && changes[SAVED_ANSWERS_KEY]) guard(loadAnswers)();
  if (
    area === "local" &&
    [
      PROFILE_KEY,
      SKILL_MERGES_KEY,
      SKILL_NOTES_KEY,
      MODEL_KEY,
      DETAILS_KEY,
      APPLICATIONS_KEY,
      SAVED_ANSWERS_KEY,
      GUIDE_HIDDEN_KEY,
    ].some((key) => changes[key])
  )
    guard(loadSummaries)();
});

async function start() {
  if ((await refresh()) !== "unlocked") return;
  await guard(loadProfile)();
  await guard(loadKeptResume)();
  await guard(loadNotes)();
  await guard(loadModel)();
  await guard(loadDetails)();
  await guard(loadAnswers)();
  await guard(loadSummaries)();
  await guard(draftOnVisit)();
  await guard(gatherDetails)();
}

renderBrandBar($("app-bar"), { current: "settings" });
$("version").textContent = chrome.runtime.getManifest().version;
showPage();
void start();
