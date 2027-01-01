// Message handling for the service worker. The worker wires this to
// chrome.runtime.onMessage; keeping the rules here makes them unit testable.
// Every message is checked for sender and action before anything runs.

import { ACTIONS, STEPS } from "../tools/actions.js";
import { placeRegion, suggestCities } from "../tools/cities.js";
import { fail } from "../tools/result.js";

export { ACTIONS };

// The rating card's three buttons, and the status each one gives the job.
const TRACKED_AS = { [ACTIONS.SAVE_JOB]: "saved", [ACTIONS.SKIP_JOB]: "skipped", [ACTIONS.APPLY_JOB]: "applying" };

const allowedList = Object.values(ACTIONS).join(", ");

// [{ id, label, value }] from the panel on the page, so checked before use.
const isAnswers = (list, keys) =>
  Array.isArray(list) &&
  list.length > 0 &&
  list.length <= 100 &&
  list.every((item) => keys.every((key) => typeof item?.[key] === "string"));

const hasTextPoints = ({ points = "" }) => typeof points === "string";

// The applied check's steps travel with the form's, since both start at the page.
const appliedSteps = {
  [STEPS.APPLIED_PENDING]: (check) => check.pending(),
  [STEPS.APPLIED_HERE]: (check) => check.here(),
  applied_undo: (check, _message, tabId) => check.undo(tabId),
  [STEPS.UNSKIP]: (check, { jobId }) => (typeof jobId === "string" ? check.unskip(jobId) : fail("Unskip needs a job.")),
  [STEPS.CLOSED_UNDO]: (check, { jobId }) =>
    typeof jobId === "string" ? check.reopen(jobId) : fail("Undo needs a job."),
  [STEPS.APPLIED_ANSWER]: (check, { jobId, applied }) =>
    typeof jobId === "string" && typeof applied === "boolean"
      ? check.answer(jobId, applied)
      : fail("An answer needs a job and yes or no."),
};

// The panel on a page cannot read the built-in list itself.
function citiesFor(text) {
  if (typeof text !== "string" || text.length > 100) return fail("Cities need the typed text.");
  return { ok: true, cities: suggestCities(text).map((city) => ({ name: city.name, detail: placeRegion(city) })) };
}

async function formStep({ fillForm, appliedCheck, statusNotice, saveJob, review }, message, tabId) {
  const { step, answers } = message;
  if (step === STEPS.APPLIED_RATED) return saveJob("applied", message.quickId); // "I already applied", on the rating
  if (step === STEPS.CLOSED_RATED) return saveJob("closed", message.quickId); // "Job closed", on the rating
  if (Object.hasOwn(appliedSteps, step)) return appliedSteps[step](appliedCheck, message, tabId);
  if (step === STEPS.DETECT) return fillForm.detect();
  if (step === STEPS.REVIEW) return tabId ? review(tabId) : fail("Only the box on a page asks for a review.");
  if (step === "cities") return citiesFor(message.text);
  if (step === STEPS.STATUS_UNDO) return statusNotice.undo(tabId);
  if (step === "dismiss") {
    await statusNotice.dismiss(tabId);
    return fillForm.dismiss(tabId);
  }
  if (step === "draft" && isAnswers(answers, ["id", "label"]) && answers.every(hasTextPoints))
    return fillForm.draft(tabId, answers);
  if (step === "swap" && isAnswers(answers, ["id", "label", "from", "value"])) return fillForm.swap(tabId, answers);
  if (step === "save" && isAnswers(answers, ["id", "label", "value"])) return fillForm.save(tabId, answers);
  if (step !== STEPS.FILL) return fail("A form message needs a step: detect, fill, draft, save, swap or dismiss.");
  const { ok, error } = await fillForm.start(tabId);
  return ok ? { ok } : { ok, error };
}

export async function handleMessage(message, sender, selfId, deps) {
  try {
    return await route(message, sender, selfId, deps);
  } catch (error) {
    if (error?.code === "vault_locked") return { ok: false, locked: true, error: error.message };
    throw error;
  }
}

async function route(message, sender, selfId, deps) {
  const {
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
    openTab,
    review,
  } = deps;
  if (!sender || sender.id !== selfId) return fail("Message rejected: it did not come from this extension.");
  if (message === null || typeof message !== "object") {
    return fail(`Message must be an object with an action field. Allowed actions: ${allowedList}.`);
  }
  if (Object.hasOwn(TRACKED_AS, message.action))
    return saveJob(TRACKED_AS[message.action], message.quickId, { undo: message.undo === true });
  switch (message.action) {
    case ACTIONS.CAPTURE_LINKEDIN:
      return captureLinkedIn();
    case ACTIONS.QUICK_CHECK:
      return quickCheck({ pastedText: message.pastedText });
    case ACTIONS.START_RUN:
      return runs.start({ pastedText: message.pastedText, cutOk: message.cutOk });
    case ACTIONS.CANCEL_RUN:
      return runs.cancel();
    case ACTIONS.GET_RUN:
      return { ok: true, data: { run: await runs.current() } };
    case ACTIONS.SUGGEST_LINE:
      return suggestLine({ jobId: message.jobId, skill: message.skill, done: message.done });
    case ACTIONS.OPEN_SAVED:
      return openSaved({ url: message.url });
    case ACTIONS.SET_SKILL:
      return setSkill({ skill: message.skill, have: message.have, runId: message.runId });
    case ACTIONS.OPEN_TAB:
      // Only the panel on a page asks, so the job's tab is the sender's.
      return sender.tab ? openTab(sender.tab.id) : fail("Only the panel on a page can move to a new tab.");
    case ACTIONS.FORM:
      // From the button on a page it is that tab. Parakh's own pages mean the one in front.
      return formStep(
        { fillForm, appliedCheck, statusNotice, saveJob, review },
        message,
        sender.url?.startsWith("chrome-extension://") ? undefined : sender.tab?.id,
      );
    default:
      return fail(`Unknown action "${String(message.action).slice(0, 20)}". Allowed actions: ${allowedList}.`);
  }
}
