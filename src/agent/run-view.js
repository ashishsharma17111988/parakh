// Turns the agent's events into the small record the popup draws. Pure: each
// function returns a new record. Page text and resume text are left out, since
// the record outlives the run and the popup does not need them.

export const RUN_KEY = "run";
export const TRACE_KEY = "trace"; // the finished reviews the trace page lists
const MAX_TRACED = 10;
const MAX_DETAIL = 1500;
const MAX_TEXT = 4000;

const clip = (text, max) => (text.length > max ? `${text.slice(0, max)}...` : text);
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const countOf = (list, status) => list.filter((item) => item.status === status).length;

// Fields that hold whole documents are shown as a length only.
const PRIVATE_FIELDS = new Set(["untrustedPageText", "resumeText", "linkedinText"]);
const hidePrivate = (key, value) =>
  PRIVATE_FIELDS.has(key) && typeof value === "string" ? `[${value.length} characters, not shown]` : value;
const detailOf = (value) => clip(JSON.stringify(value, hidePrivate, 2) ?? "", MAX_DETAIL);

function readableArguments(raw) {
  if (typeof raw !== "string") return detailOf(raw ?? {});
  try {
    return detailOf(JSON.parse(raw));
  } catch {
    return clip(raw, MAX_DETAIL);
  }
}

const SUMMARIES = {
  get_job_page: (data) => `Read "${clip(data.title, 80)}" (${data.untrustedPageText.length} characters)`,
  get_my_profile: (data) =>
    `Read your profile: ${plural(data.skills.length, "saved skill")}, ${data.resumeText.length} characters of resume`,
  match_skills: (data) =>
    `Score ${data.score}: ${data.matched.length} matched, ${data.missing.length} missing, ${data.unverified.length} not verified`,
  calculate_experience: (data) => `${plural(data.years, "year")} of experience`,
  check_dealbreakers: ({ results }) =>
    `${countOf(results, "pass")} met, ${countOf(results, "fail")} not met, ${results.length - countOf(results, "pass") - countOf(results, "fail")} not checked`,
};

const summaryOf = (name, result) => (result.ok ? (SUMMARIES[name]?.(result.data) ?? "Done") : result.error);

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

export function finishRun(run, { status, error = null }) {
  const steps = run.steps.map((step) =>
    step.status === "running" ? { ...step, status: "stopped", summary: "Stopped" } : step,
  );
  return { ...run, status, error, steps };
}

// Newest first. Session storage holds them, so they go when the browser closes.
export const withRun = (history, run) => [run, ...history.filter((old) => old.id !== run.id)].slice(0, MAX_TRACED);

const timed = ({ ms }) => (ms === undefined ? {} : { ms });

export function applyEvent(run, event) {
  switch (event.type) {
    case "model": {
      const asked = (event.message.tool_calls ?? []).map((call) => call?.function?.name ?? "unknown");
      const step = {
        kind: "model",
        step: event.step,
        sent: event.sent,
        text: clip(event.message.content ?? "", MAX_TEXT),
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
        input: readableArguments(event.arguments),
        output: "",
      };
      return { ...run, steps: [...run.steps, step] };
    }
    case "tool_result": {
      const { result } = event;
      const done = {
        status: result.ok ? "ok" : "error",
        summary: summaryOf(event.name, result),
        output: detailOf(result),
        ...timed(event),
      };
      const index = run.steps.findLastIndex((step) => step.kind === "tool" && step.id === event.id);
      const steps = run.steps.map((step, i) => (i === index ? { ...step, ...done } : step));
      const card = result.ok ? { ...run.card, ...CARD_FIELDS[event.name]?.(result.data) } : run.card;
      return { ...run, steps, card };
    }
    default:
      return run; // how a run ended comes from the loop's return value
  }
}
