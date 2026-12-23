// Service worker entry. Wiring only: listeners are registered at top level so
// they survive the worker being stopped and restarted.
import { runAgent } from "../agent/loop.js";
import { REVIEW_REQUEST, buildSystemPrompt } from "../agent/prompts.js";
import { createRegistry } from "../agent/registry.js";
import { createRunState } from "../agent/run-state.js";
import { createOpenAiClient } from "../ports/openai.js";
import { createPageReader } from "../ports/page-reader.js";
import { createPermissions } from "../ports/permissions.js";
import { createStorage } from "../ports/storage.js";
import { createTools } from "../tools/index.js";
import { createProtectedStorage } from "../vault/compose.js";
import { createCaptureLinkedIn } from "./capture-linkedin.js";
import { createKeyStore } from "./key-store.js";
import { handleMessage } from "./messages.js";
import { createReadyCheck } from "./ready-check.js";
import { createRunController } from "./run-controller.js";
import { createSaveJob, trackRun } from "./save-job.js";

const KEEP_ALIVE_MS = 20_000; // Chrome stops an idle worker after 30 seconds

const { storage } = createProtectedStorage(chrome);
const keyStore = createKeyStore(storage);
const readPage = createPageReader({ chromeApi: chrome });
const captureLinkedIn = createCaptureLinkedIn({ readPage, storage });
const llm = createOpenAiClient({ getKey: () => keyStore.get() });
const clock = { now: () => new Date() };
const newId = () => crypto.randomUUID();

function runReview({ page, onStep, signal }) {
  const tools = createTools({ storage, clock, newId, runState: createRunState(), readPage: async () => page });
  return runAgent({ llm, registry: createRegistry(tools), system: buildSystemPrompt(), userRequest: REVIEW_REQUEST, onStep, signal });
}

// Any extension API call resets the idle timer. It stops with the review.
function keepAlive() {
  const timer = setInterval(() => void chrome.runtime.getPlatformInfo(), KEEP_ALIVE_MS);
  return () => clearInterval(timer);
}

const runs = createRunController({
  store: createStorage(chrome.storage.session),
  checkReady: createReadyCheck({ keyStore, permissions: createPermissions(chrome), storage }),
  readPage,
  runReview,
  clock,
  newId,
  keepAlive,
  onFinished: (run) => trackRun({ storage, clock }, run, { picked: false }),
});

const saveJob = createSaveJob({ currentRun: runs.current, storage, clock });

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender, chrome.runtime.id, { keyStore, captureLinkedIn, runs, saveJob })
    .then(sendResponse)
    .catch(() => sendResponse({ ok: false, error: "Something went wrong in the background worker. Try again." }));
  return true; // the answer arrives later
});
