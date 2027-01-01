// The names of the messages Parakh's pages send the background worker.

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

// session: the tab whose page asked for a review. Parakh reads it as it opens.
export const REVIEW_ASKED_KEY = "reviewAsked";

export const STEPS = Object.freeze({
  APPLIED_ANSWER: "applied_answer",
  APPLIED_HERE: "applied_here",
  APPLIED_PENDING: "applied_pending",
  APPLIED_RATED: "applied_rated",
  CLOSED_RATED: "closed_rated",
  CLOSED_UNDO: "closed_undo",
  DETECT: "detect",
  FILL: "fill",
  REVIEW: "review",
  UNSKIP: "unskip",
  STATUS_UNDO: "status_undo",
});
