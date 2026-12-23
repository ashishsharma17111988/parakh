// Service worker entry. Wiring only: listeners are registered at top level so
// they survive the worker being stopped and restarted.
import { handleMessage } from "./messages.js";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  sendResponse(handleMessage(message, sender, chrome.runtime.id));
});
