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
});

const allowedList = Object.values(ACTIONS).join(", ");
const fail = (error) => ({ ok: false, error });

export async function handleMessage(message, sender, selfId, deps) {
  try {
    return await route(message, sender, selfId, deps);
  } catch (error) {
    if (error?.code === "vault_locked") return { ok: false, locked: true, error: error.message };
    throw error;
  }
}

async function route(message, sender, selfId, deps) {
  const { captureLinkedIn, quickCheck, runs, saveJob, suggestLine, openSaved, setSkill } = deps;
  if (!sender || sender.id !== selfId) return fail("Message rejected: it did not come from this extension.");
  if (message === null || typeof message !== "object") {
    return fail(`Message must be an object with an action field. Allowed actions: ${allowedList}.`);
  }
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
    case ACTIONS.SAVE_JOB:
      return saveJob("saved");
    case ACTIONS.SKIP_JOB:
      return saveJob("skipped");
    case ACTIONS.APPLY_JOB:
      return saveJob("applying");
    case ACTIONS.SUGGEST_LINE:
      return suggestLine({ jobId: message.jobId, skill: message.skill, done: message.done });
    case ACTIONS.OPEN_SAVED:
      return openSaved({ url: message.url });
    case ACTIONS.SET_SKILL:
      return setSkill({ skill: message.skill, have: message.have });
    default:
      return fail(`Unknown action "${String(message.action).slice(0, 20)}". Allowed actions: ${allowedList}.`);
  }
}
