// Settings page wiring. The rules live in profile-form.js and the readers;
// this file only connects them to the page.

import { createAgentServer } from "../ports/agent-server.js";
import { readResumeFile } from "../resume/read-resume-file.js";
import { keepResume, readKeptResume, removeKeptResume } from "../tools/resume-file.js";
import { renderBrandBar, showMenu } from "../ui/brand.js";
import { dots, el, withChildren } from "../ui/dom.js";
import { APPLICATIONS_KEY, listApplications } from "../tools/applications.js";
import { MAX_LINKEDIN_CHARS, PROFILE_KEY, experienceText, hasExperience, normalizeProfile } from "../tools/profile.js";
import { SKILL_NOTES_KEY, listSkillNotes, removeSkillNote } from "../tools/skill-notes.js";
import { readSaved, SAVED_ANSWERS_KEY, writeSaved } from "../tools/answer-bank.js";
import {
  DETAILS_KEY,
  DRAFT_KEY,
  mergeDraft,
  normalizeDetails,
  readDetails,
  readDraft,
  saveDetails,
  saveDraft,
} from "../tools/details.js";
import { parseCallLimit, readCallLimit, saveCallLimit } from "../tools/call-limit.js";
import { modelField } from "../tools/model-choice.js";
import { MODEL_KEY, SERVICES, formToChoice, readModelChoice, saveModelChoice } from "../tools/model-choice.js";
import { MIN_PASSPHRASE_LENGTH } from "../vault/vault.js";
import { createProtectedStorage } from "../vault/compose.js";
import { renderUnlockForm } from "../vault/vault-ui.js";
import { readDetailsForm, renderDetails } from "./details-view.js";
import { readAnswersForm, renderAnswers } from "./answers-view.js";
import { GUIDE_HIDDEN_KEY, guideSteps, sourceName } from "./guide.js";
import { renderGuide } from "./guide-view.js";
import { pageFromHash, pageTitle, showPages } from "./pages.js";
import { formToProfile, parseLinkedInUrl, profileToForm } from "./profile-form.js";
import { createSkillsView } from "./skills-view.js";
import { createSkillsSource, DETAILS_SOURCE_KEY } from "../tools/skills-source.js";
import { createLocationsView } from "./locations-view.js";
import { createFollowView } from "../ui/follow-view.js";
import { summaries } from "./summaries.js";

const $ = (id) => document.getElementById(id);
const { storage, vault } = createProtectedStorage(chrome);
const server = createAgentServer();
const modeBoxes = () => [...document.querySelectorAll('input[name="mode"]')];

function say(id, text) {
  $(id).textContent = text;
}

// The connection line is grey while testing, then green or red with a mark, so
// the outcome does not rest on colour alone.
function sayConnection(text, tone = "note") {
  $("model-status").className = tone;
  say("model-status", text);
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
createFollowView();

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
  // Also catches a LinkedIn profile saved from the popup while this page was closed.
  if (await skillsSource.isNew(experienceText(profile))) skillsView.find();
}

async function loadNotes() {
  const notes = await listSkillNotes(storage);
  $("notes-empty").hidden = notes.length > 0;
  $("notes").replaceChildren(
    ...notes.map(({ skill, done }) => {
      const remove = el("button", "Delete", { type: "button", "aria-label": `Delete what you wrote about ${skill}` });
      remove.addEventListener(
        "click",
        guard(() => removeSkillNote(storage, skill)),
      );
      return withChildren(el("li"), withChildren(el("span"), el("strong", `${skill}: `), done), remove);
    }),
  );
}

async function loadSummaries() {
  const saved = {
    profile: normalizeProfile(await storage.get(PROFILE_KEY)),
    choice: await readModelChoice(storage),
    details: await readDetails(storage),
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
  if (await readDetails(storage)) return;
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

const backToList = () => (location.hash = ""); // the rows there show what was saved

async function loadDetails() {
  const saved = (await readDetails(storage)) ?? (await readDraft(storage));
  renderDetails(
    $("details-fields"),
    saved ?? { details: {}, answers: {} },
    normalizeProfile(await storage.get(PROFILE_KEY)),
  );
}

async function loadAnswers() {
  const saved = await readSaved(storage);
  $("answers-empty").hidden = saved.length > 0;
  renderAnswers($("answers-list"), saved);
}

// True when a draft is on screen.
async function draftDetails(doing) {
  const profile = normalizeProfile(await storage.get(PROFILE_KEY));
  if (!profile) return say("details-status", "Save your resume first.");
  $("details-draft").disabled = true;
  say("details-status", `${doing} A local model can take a minute.`);
  try {
    const sent = readDetailsForm($("details-fields"));
    const { answers } = normalizeDetails(sent);
    const draft = await server.draftDetails({ profile, answers, ...(await modelField(storage)) });
    renderDetails($("details-fields"), mergeDraft(readDetailsForm($("details-fields")), draft, sent), profile);
    say("details-status", "Check these, then press Approve and save.");
    return true;
  } catch (error) {
    say("details-status", error.message);
  } finally {
    $("details-draft").disabled = false;
  }
}

const MODEL_PLACEHOLDERS = {
  openai: "gpt-6-luna",
  grok: "grok-4.7",
  gemini: "gemini-3.8-flash",
  openrouter: "company/model",
};
const MODEL_HINTS = {
  openai: "Optional. Leave it empty to use gpt-6-luna. The model must support tools.",
  claude: "Optional. Leave it empty to use the usual Claude model.",
  grok: "Optional. Leave it empty to use grok-4.7. The model must support tools.",
  gemini: "Optional. Leave it empty to use gemini-3.8-flash. The model must support tools.",
  openrouter: "The company, a slash, then the model, as openrouter.ai/models shows it.",
  ollama: "For example llama3.2",
};

// Only the fields the chosen service uses are shown.
function showModelFields() {
  const provider = $("model-provider").value;
  for (const part of document.querySelectorAll("[data-field]"))
    part.hidden = !SERVICES[provider].fields.includes(part.dataset.field);
  say("model-hint", MODEL_HINTS[provider] ?? "");
  $("model-model").placeholder = MODEL_PLACEHOLDERS[provider] ?? "";
  say("model-goes-to", SERVICES[provider].goesTo);
  const { steps } = SERVICES[provider];
  $("model-steps").replaceChildren(...steps.map((step) => el("li", step)));
  $("model-steps").hidden = steps.length === 0;
}

// The saved key is never put back into the page.
async function loadModel() {
  const choice = await readModelChoice(storage);
  $("model-provider").value = choice?.provider ?? "";
  $("model-model").value = choice?.model ?? "";
  $("model-baseUrl").value = choice?.baseUrl ?? "";
  $("model-apiKey").value = "";
  $("model-apiKey").placeholder = choice?.apiKey ? "A key is saved. Type to replace it." : "";
  $("model-calls").value = await readCallLimit(storage);
  showModelFields();
}

async function readModelForm() {
  const form = Object.fromEntries(
    ["provider", "model", "baseUrl", "apiKey"].map((name) => [name, $(`model-${name}`).value]),
  );
  const model = formToChoice(form, await readModelChoice(storage));
  const calls = parseCallLimit($("model-calls").value);
  const errors = [...(model.ok ? [] : model.errors), ...(calls.ok ? [] : [calls.error])];
  $("model-errors").replaceChildren(...errors.map((error) => el("li", error)));
  sayConnection("");
  return { ok: errors.length === 0, choice: model.choice, callLimit: calls.limit };
}

$("model-provider").append(...Object.entries(SERVICES).map(([value, { label }]) => el("option", label, { value })));
$("model-provider").addEventListener("change", () => {
  $("model-model").value = $("model-baseUrl").value = $("model-apiKey").value = "";
  $("model-apiKey").placeholder = "";
  sayConnection("");
  showModelFields();
});

$("model-form").addEventListener(
  "submit",
  guard(async (event) => {
    event.preventDefault();
    const result = await readModelForm();
    if (!result.ok) return;
    await saveModelChoice(storage, result.choice);
    await saveCallLimit(storage, result.callLimit);
    await loadModel();
    backToList();
  }),
);

$("model-test").addEventListener(
  "click",
  guard(async () => {
    const result = await readModelForm();
    if (!result.ok) return;
    const button = $("model-test");
    button.disabled = true;
    button.replaceChildren("Testing", dots());
    sayConnection("Testing connection");
    $("model-status").append(dots());
    try {
      await server.testConnection(result.choice ? { model: result.choice } : {});
      sayConnection("\u2713 Connected. The model is ready.", "good outcome");
    } catch (error) {
      sayConnection(`\u2715 ${error.message}`, "low outcome");
    } finally {
      button.disabled = false;
      button.textContent = "Test connection";
    }
  }),
);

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

async function takeResume(event) {
  const file = event.target.files[0];
  if (!file) return;
  say("file-status", "Reading the file...");
  const result = await readResumeFile(file);
  if (!result.ok) return say("file-status", result.error);
  $("resume-text").value = result.text;
  const kept = await keepResume(storage, file);
  await loadKeptResume();
  const tooBig = kept ? "" : " The file is over 3 MB, so only its text is kept.";
  say(
    "file-status",
    `Read ${result.text.length} characters from ${file.name}. Check the text below, then press Save profile.${tooBig}`,
  );
}

$("resume-file").addEventListener("change", guard(takeResume));

$("linkedin-pdf").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  say("linkedin-pdf-status", "Reading the file...");
  const result = await readResumeFile(file);
  if (!result.ok) return say("linkedin-pdf-status", result.error);
  $("linkedin-text").value = result.text.slice(0, MAX_LINKEDIN_CHARS);
  say("linkedin-pdf-status", `Read ${file.name}. Check the text below, then press Save profile.`);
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
      for (const error of result.errors) {
        const item = document.createElement("li");
        item.textContent = error;
        list.append(item);
      }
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
    await draftDetails("Refining with AI.");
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
    [PROFILE_KEY, SKILL_NOTES_KEY, MODEL_KEY, DETAILS_KEY, APPLICATIONS_KEY, SAVED_ANSWERS_KEY, GUIDE_HIDDEN_KEY].some(
      (key) => changes[key],
    )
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
start();
