// The trace page, for checking how a rating was made. It reads the records the
// worker keeps. It changes nothing.

import { RUN_KEY, TRACE_KEY, traceCopy } from "../agent/run-view.js";
import { readDetails } from "../tools/details.js";
import { createHider } from "../tools/privacy.js";
import { readProfile } from "../tools/profile.js";
import { createStorage } from "../ports/storage.js";
import { createProtectedStorage } from "../vault/compose.js";
import { listReviews } from "./trace-model.js";
import { renderReviews } from "./trace-view.js";

const { vault, storage } = createProtectedStorage(chrome);
const store = createStorage(chrome.storage.session);

function describe(unlocked, reviews) {
  if (!unlocked) return "Parakh is locked. Unlock it in settings, then reload this page.";
  return reviews.length > 0 ? "" : "No review has run since the browser was opened.";
}

// The review under way is the popup's record, so it is cleaned before drawing.
async function current() {
  const run = await store.get(RUN_KEY);
  if (!run) return run;
  const hide = createHider({ details: await readDetails(storage), profile: await readProfile(storage) });
  return traceCopy(run, hide);
}

async function draw() {
  const unlocked = (await vault.status()) === "unlocked";
  const reviews = unlocked ? listReviews((await store.get(TRACE_KEY)) ?? [], await current()) : [];
  document.getElementById("status").textContent = describe(unlocked, reviews);
  renderReviews(document.getElementById("reviews"), reviews);
}

chrome.storage.session.onChanged.addListener((changes) => {
  if (changes[RUN_KEY] || changes[TRACE_KEY]) draw();
});

draw();
