// Message handling for the service worker. The worker wires this to
// chrome.runtime.onMessage; keeping the rules here makes them unit testable.
// Every message is checked for sender and action before anything runs.

export const ACTIONS = Object.freeze({
  CAPTURE_LINKEDIN: "capture_linkedin",
  START_RUN: "start_run",
  CANCEL_RUN: "cancel_run",
  GET_RUN: "get_run",
  SAVE_JOB: "save_job",
  SKIP_JOB: "skip_job",
  APPLY_JOB: "apply_job",
  SUGGEST_LINE: "suggest_line",
  QUICK_CHECK: "quick_check",
  OPEN_SAVED: "open_saved",
  SET_SKILL: "set_skill",
  FORM: "form",
  OPEN_TAB: "tab",
});

// The rating card's three buttons, and the status each one gives the job.
const TRACKED_AS = { [ACTIONS.SAVE_JOB]: "saved", [ACTIONS.SKIP_JOB]: "skipped", [ACTIONS.APPLY_JOB]: "applying" };

const allowedList = Object.values(ACTIONS).join(", ");
const fail = (error) => ({ ok: false, error });

// [{ id, label, value }] from the panel on the page, so checked before use.
const isAnswers = (list, keys) =>
  Array.isArray(list) &&
  list.length > 0 &&
  list.length <= 100 &&
  list.every((item) => keys.every((key) => typeof item?.[key] === "string"));

// The applied check's steps travel with the form's, since both start at the page.
const appliedSteps = {
  applied_pending: (check) => check.pending(),
  applied_here: (check) => check.here(),
  applied_undo: (check, _message, tabId) => check.undo(tabId),
  unskip: (check, { jobId }) => (typeof jobId === "string" ? check.unskip(jobId) : fail("Unskip needs a job.")),
  closed_undo: (check, { jobId }) => (typeof jobId === "string" ? check.reopen(jobId) : fail("Undo needs a job.")),
  applied_answer: (check, { jobId, applied }) =>
    typeof jobId === "string" && typeof applied === "boolean"
      ? check.answer(jobId, applied)
      : fail("An answer needs a job and yes or no."),
};

async function formStep({ fillForm, appliedCheck, saveJob }, message, tabId) {
  const { step, answers } = message;
  if (step === "applied_rated") return saveJob("applied", message.quickId); // "I already applied", on the rating
  if (step === "closed_rated") return saveJob("closed", message.quickId); // "Job closed", on the rating
  if (Object.hasOwn(appliedSteps, step)) return appliedSteps[step](appliedCheck, message, tabId);
  if (step === "detect") return fillForm.detect();
  if (step === "dismiss") return fillForm.dismiss(tabId);
  if (step === "draft" && isAnswers(answers, ["id", "label"])) return fillForm.draft(tabId, answers);
  if (step === "save" && isAnswers(answers, ["id", "label", "value"])) return fillForm.save(tabId, answers);
  if (step !== "fill") return fail("A form message needs a step: detect, fill, draft, save or dismiss.");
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
    openTab,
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
      return runs.start({ pastedText: message.pastedText });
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
        { fillForm, appliedCheck, saveJob },
        message,
        sender.url?.startsWith("chrome-extension://") ? undefined : sender.tab?.id,
      );
    default:
      return fail(`Unknown action "${String(message.action).slice(0, 20)}". Allowed actions: ${allowedList}.`);
  }
}
