// Service worker entry. Wiring only: listeners are registered at top level so
// they survive the worker being stopped and restarted.
import { createAgent } from "../ports/agent.js";
import { pressAddEntry } from "../ports/add-entry.js";
import { removeStatusNotice, showFillPanel } from "../ports/fill-panel.js";
import { extractPageText } from "../ports/extract-page.js";
import { createStatusNotice } from "./status-notice.js";
import { fillFormFields, readFormFields } from "../ports/form-fields.js";
import { jobTabs } from "../ports/job-tab.js";
import { asksForNewPassword, showsAppliedButton, showsClosed, showsConfirmation } from "../ports/page-checks.js";
import { createPageLoader } from "../ports/load-page.js";
import { createPageReader } from "../ports/page-reader.js";
import { createStorage } from "../ports/storage.js";
import { lightUpOn } from "../ports/toolbar-icon.js";
import { createProtectedStorage } from "../vault/compose.js";
import { readDetails } from "../tools/details.js";
import { createHider } from "../tools/privacy.js";
import { readProfile } from "../tools/profile.js";
import { saveReview } from "../tools/saved-reviews.js";
import { createAppliedCheck } from "./applied-check.js";
import { createCaptureLinkedIn } from "./capture-linkedin.js";
import { createFillForm } from "./fill-form.js";
import { createFloating } from "./floating.js";
import { createFollow } from "./follow.js";
import { createJobPage } from "./job-page.js";
import { JOB_PAGES, PROFILE_PAGES } from "./job-sites.js";
import { handleMessage } from "./messages.js";
import { createOpenSaved } from "./open-saved.js";
import { createSetSkill } from "./set-skill.js";
import { createQuickCheck } from "./quick-check.js";
import { createReadyCheck } from "./ready-check.js";
import { createRemoteReview } from "./remote-review.js";
import { createRunController } from "./run-controller.js";
import { createSaveJob, trackRun } from "./save-job.js";
import { createSuggestLine } from "./suggest-line.js";

const KEEP_ALIVE_MS = 20_000; // Chrome stops an idle worker after 30 seconds

const { storage } = createProtectedStorage(chrome);
// Parakh in a tab of its own works on the job's tab.
const pageChrome = jobTabs(chrome);
const readPage = createPageReader({ chromeApi: pageChrome });
const captureLinkedIn = createCaptureLinkedIn({
  readPage,
  loadPage: createPageLoader({ chromeApi: pageChrome }),
  storage,
});
const server = createAgent();
const clock = { now: () => new Date() };
const newId = () => crypto.randomUUID();
// A check reads the job alone; the other readers need the whole page.
const jobPage = createJobPage(createPageReader({ chromeApi: pageChrome, jobOnly: true }));
const session = createStorage(chrome.storage.session);
const quickCheck = createQuickCheck({ storage, jobPage, session, newId });

// Any extension API call resets the idle timer. It stops with the review.
function keepAlive() {
  const timer = setInterval(() => void chrome.runtime.getPlatformInfo(), KEEP_ALIVE_MS);
  return () => clearInterval(timer);
}

const runs = createRunController({
  store: createStorage(chrome.storage.session),
  checkReady: createReadyCheck({ storage }),
  jobPage,
  runReview: createRemoteReview({ server, storage }),
  clock,
  newId,
  keepAlive,
  loadHider: async () => createHider({ details: await readDetails(storage), profile: await readProfile(storage) }),
  onFinished: async (run) => {
    await saveReview(storage, run, await readProfile(storage));
    await trackRun({ storage, clock }, run);
  },
});

const appliedCheck = createAppliedCheck({
  chromeApi: pageChrome,
  page: { showsAppliedButton, showsClosed, showsConfirmation, showPanel: showFillPanel },
  storage,
  session: createStorage(chrome.storage.session),
  clock,
  readPage,
});
const saveJob = createSaveJob({ currentRun: runs.current, session, storage, clock, onApplying: appliedCheck.started });
const suggestLine = createSuggestLine({ storage, server, clock, keepAlive });
const openSaved = createOpenSaved({ storage, runs });
const setSkill = createSetSkill({ storage, runs });
const fillForm = createFillForm({
  chromeApi: pageChrome,
  page: {
    readFields: readFormFields,
    fillFields: fillFormFields,
    addEntry: pressAddEntry,
    showPanel: showFillPanel,
    asksForNewPassword,
  },
  storage,
  session: createStorage(chrome.storage.session),
  server,
  keepAlive,
  onStart: appliedCheck.follow,
});

const follow = createFollow({
  chromeApi: chrome,
  page: { showPanel: showFillPanel },
  storage,
  session: createStorage(chrome.storage.session),
  fillForm,
  appliedCheck,
  clock,
});

const statusNotice = createStatusNotice({
  chromeApi: chrome,
  page: { showPanel: showFillPanel, removeNotice: removeStatusNotice, readText: extractPageText },
  storage,
  session: createStorage(chrome.storage.session),
  appliedCheck,
});

const floating = createFloating({
  chromeApi: chrome,
  store: chrome.storage.local,
  session: chrome.storage.session,
});
for (const event of [chrome.runtime.onInstalled, chrome.runtime.onStartup, chrome.permissions.onAdded]) {
  event.addListener(() => void floating.sync());
}
chrome.permissions.onRemoved.addListener(() => void floating.sync());
chrome.tabs.onUpdated.addListener((...update) => void floating.onUpdated(...update));
chrome.action.onClicked.addListener((tab) => void floating.open(tab));
chrome.tabs.onCreated.addListener((tab) => void follow.onCreated(tab));
// A page gets one notice: that the job was followed here, was received or is
// already done with, or else the Fill button.
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (await follow.onUpdated(tabId, change)) return;
  if (await appliedCheck.onUpdated(tabId, change)) return;
  if (!(await statusNotice.onUpdated(tabId, change))) await fillForm.onUpdated(tabId, change);
});

chrome.runtime.onInstalled.addListener(() => void lightUpOn(chrome, [...JOB_PAGES, ...PROFILE_PAGES]));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const actions = {
    captureLinkedIn,
    quickCheck,
    runs,
    saveJob,
    suggestLine,
    openSaved,
    setSkill,
    fillForm,
    appliedCheck,
    statusNotice,
    openTab: floating.openTab,
    review: floating.review,
  };
  handleMessage(message, sender, chrome.runtime.id, actions)
    .then(sendResponse)
    .catch(() => sendResponse({ ok: false, error: "Something went wrong in the background worker. Try again." }));
  return true; // the answer arrives later
});
