// Service worker entry. Wiring only: listeners are registered at top level so
// they survive the worker being stopped and restarted.
import { createPageReader } from "../ports/page-reader.js";
import { createProtectedStorage } from "../vault/compose.js";
import { createCaptureLinkedIn } from "./capture-linkedin.js";
import { createKeyStore } from "./key-store.js";
import { handleMessage } from "./messages.js";

const { storage } = createProtectedStorage(chrome);
const keyStore = createKeyStore(storage);
const captureLinkedIn = createCaptureLinkedIn({ readPage: createPageReader({ chromeApi: chrome }), storage });

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender, chrome.runtime.id, { keyStore, captureLinkedIn })
    .then(sendResponse)
    .catch(() => sendResponse({ ok: false, error: "Something went wrong in the background worker. Try again." }));
  return true; // the answer arrives later
});
