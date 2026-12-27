// Turns the agent's events into the small record the popup draws. Pure: each
// function returns a new record. The record outlives the run, so resume and
// LinkedIn text, preferences, personal details and keys are left out of what is
// kept for the trace (ADR 0018). The job itself is shown.

import { cleanLink, createHider } from "../tools/privacy.js";

export const RUN_KEY = "run";
export const TRACE_KEY = "trace"; // the finished reviews the trace page lists
const MAX_TRACED = 10;
// Room for the longest job text and a rating of the most skills. Only something odd is cut.
const MAX_DETAIL = 24_000;
const MAX_TEXT = 4000;
const MAX_REASON = 300;

const clip = (text, max) => (text.length > max ? `${text.slice(0, max)}...` : text);
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const countOf = (list, status) => list.filter((item) => item.status === status).length;

// Fields that hold whole documents are shown as a length only.
const DOCUMENTS = new Set(["resumeText", "linkedinText"]);

function hideField(key, value, hide) {
  if (DOCUMENTS.has(key) && typeof value === "string" && value) return `[hidden: ${value.length} characters]`;
  if (key === "preferences") return "[hidden]";
  // Past job titles, and dealbreaker sentences that quote the person's preferences.
  if (key === "roles" && Array.isArray(value))
    return value.map((role) => (role?.title ? { ...role, title: "[hidden]" } : role));
  if (key === "results" && Array.isArray(value))
    return value.map((item) => (item?.detail ? { ...item, detail: "[hidden]" } : item));
  if (key === "url" && typeof value === "string" && value) return cleanLink(value);
  return typeof value === "string" ? hide.job(value) : value;
}

const detailOf = (value, hide) =>
  clip(JSON.stringify(value, (key, item) => hideField(key, item, hide), 2) ?? "", MAX_DETAIL);

// What a tool was asked, with the model's reason for asking taken out to be shown first.
function readableCall(raw, hide) {
  let given = raw ?? {};
  try {
    if (typeof raw === "string") given = JSON.parse(raw);
  } catch {
    return { reason: "", input: clip(hide.words(raw), MAX_DETAIL) };
  }
  const { reason, ...input } = given ?? {};
  return {
    reason: typeof reason === "string" ? clip(hide.words(reason), MAX_REASON) : "",
    input: detailOf(input, hide),
  };
}

const SUMMARIES = {
  get_job_page: (data) => `Read "${clip(data.title, 80)}" (${data.untrustedPageText.length} characters)`,
  get_my_profile: (data) =>
    `Read your profile: ${plural(data.skills.length, "saved skill")}, ${data.resumeText.length} characters of resume`,
  match_skills: (data) =>
    `Score ${data.score}: ${data.matched.length} matched, ${data.missing.length} missing, ${data.unverified.length} not verified`,
  calculate_experience: ({ years }) =>
    years === null ? "No dated jobs, so experience is unknown" : `${plural(years, "year")} of experience`,
  check_dealbreakers: ({ results }) =>
    `${countOf(results, "pass")} met, ${countOf(results, "fail")} not met, ${results.length - countOf(results, "pass") - countOf(results, "fail")} not checked`,
};

const summaryOf = (name, result, hide) =>
  result.ok ? hide.job(SUMMARIES[name]?.(result.data) ?? "Done") : hide.words(result.error);

// What the rating card shows comes from tool results only, never from the
// model's text (ADR 0004). A later call replaces an earlier one.
const CARD_FIELDS = {
  get_job_page: (data) => ({ job: { title: clip(data.title, 200), url: data.url } }),
  match_skills: ({ score, posting, matched, missing, unverified }) => ({
    posting,
    match: { score, matched, missing, unverified },
  }),
  check_dealbreakers: ({ results }) => ({ requirements: results }),
};

export function newRun({ id, startedAt }) {
  return { id, startedAt, status: "running", steps: [], card: {}, error: null };
}

export function finishRun(run, { status, error = null }, hide = createHider()) {
  const steps = run.steps.map((step) =>
    step.status === "running" ? { ...step, status: "stopped", summary: "Stopped" } : step,
  );
  return { ...run, status, error: error && hide.words(error), steps };
}

// The copy of a record that the trace page lists: only what it draws, with the
// job's title and address cleaned. The popup's own record is left as it is.
export function traceCopy(run, hide = createHider()) {
  const { job, posting, match } = run.card;
  const card = {
    ...(job && { job: { title: hide.job(job.title ?? ""), url: job.url && cleanLink(job.url) } }),
    ...(posting && { posting: { title: hide.job(posting.title ?? ""), company: hide.job(posting.company ?? "") } }),
    ...(match && { match: { score: match.score } }),
  };
  return { ...run, card };
}

// Newest first. Session storage holds them, so they go when the browser closes.
export const withRun = (history, run) => [run, ...history.filter((old) => old.id !== run.id)].slice(0, MAX_TRACED);

const timed = ({ ms }) => (ms === undefined ? {} : { ms });

export function applyEvent(run, event, given) {
  const hide = given?.words ? given : createHider();
  switch (event.type) {
    case "model": {
      const asked = (event.message.tool_calls ?? []).map((call) => call?.function?.name ?? "unknown");
      const step = {
        kind: "model",
        step: event.step,
        sent: event.sent,
        text: clip(hide.words(event.message.content ?? ""), MAX_TEXT),
        asked,
        ...timed(event),
      };
      return { ...run, steps: [...run.steps, step] };
    }
    case "tool_call": {
      const step = {
        kind: "tool",
        id: event.id,
        name: String(event.name),
        status: "running",
        summary: "Running",
        ...readableCall(event.arguments, hide),
        output: "",
      };
      return { ...run, steps: [...run.steps, step] };
    }
    case "tool_result": {
      const { result } = event;
      const done = {
        status: result.ok ? "ok" : "error",
        summary: summaryOf(event.name, result, hide),
        output: detailOf(result, hide),
        ...timed(event),
      };
      const index = run.steps.findLastIndex((step) => step.kind === "tool" && step.id === event.id);
      const steps = run.steps.map((step, i) => (i === index ? { ...step, ...done } : step));
      const card = result.ok ? { ...run.card, ...CARD_FIELDS[event.name]?.(result.data) } : run.card;
      return { ...run, steps, card };
    }
    case "step_limit":
      return { ...run, callLimit: event.maxSteps };
    default:
      return run; // how a run ended comes from the loop's return value
  }
}
