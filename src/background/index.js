// Service worker entry. Wiring only: listeners are registered at top level so
// they survive the worker being stopped and restarted.
import { createStorage } from "../ports/storage.js";
import { createKeyStore } from "./key-store.js";
import { handleMessage } from "./messages.js";

const keyStore = createKeyStore(createStorage(chrome.storage.local));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender, chrome.runtime.id, { keyStore })
    .then(sendResponse)
    .catch(() => sendResponse({ ok: false, error: "Something went wrong in the background worker. Try again." }));
  return true; // the answer arrives later
});
