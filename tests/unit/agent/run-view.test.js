import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, finishRun, newRun } from "../../../src/agent/run-view.js";
import { statusText } from "../../../src/popup/review-view.js";

const fresh = () => newRun({ id: "r1", startedAt: "2026-06-01T00:00:00Z" });
const play = (events) => events.reduce((run, event) => applyEvent(run, event), fresh());
const call = (id, name, args = "{}") => ({ type: "tool_call", step: 1, id, name, arguments: args });
const result = (id, name, value) => ({ type: "tool_result", step: 1, id, name, result: value });
const ok = (data) => ({ ok: true, data });
const match = (score) => ok({ score, basis: "", matched: [], missing: [], unverified: [] });

test("a model event keeps its text, the tools it asked for and the history size", () => {
  const message = {
    role: "assistant",
    content: "Reading.",
    tool_calls: [{ id: "a", function: { name: "get_job_page" } }],
  };
  assert.deepEqual(play([{ type: "model", step: 1, sent: 2, message }]).steps, [
    { kind: "model", step: 1, sent: 2, text: "Reading.", asked: ["get_job_page"] },
  ]);
});

test("a tool step runs, then shows its result", () => {
  const running = play([call("a", "calculate_experience", '{"roles":[]}')]);
  assert.equal(running.steps[0].status, "running");
  const done = applyEvent(running, result("a", "calculate_experience", ok({ years: 1 })));
  assert.equal(done.steps.length, 1);
  assert.equal(done.steps[0].status, "ok");
  assert.equal(done.steps[0].summary, "1 year of experience");
  assert.equal(running.steps[0].status, "running", "the earlier record is not changed");
});

test("resume text never enters the record, and the job text is shown", () => {
  const run = play([
    call("a", "get_job_page"),
    result("a", "get_job_page", ok({ title: "Job", url: "", truncated: false, untrustedPageText: "We need SQL." })),
    call("b", "get_my_profile"),
    result(
      "b",
      "get_my_profile",
      ok({ resumeText: "SECRET RESUME", linkedinText: "SECRET LINKEDIN", skills: ["SQL"], preferences: {} }),
    ),
  ]);
  assert.doesNotMatch(JSON.stringify(run), /SECRET/);
  assert.match(run.steps[0].output, /We need SQL\./);
  assert.match(run.steps[1].output, /hidden: 13 characters/);
  assert.match(run.steps[1].output, /"preferences": "\[hidden\]"/);
  assert.equal(run.steps[1].summary, "Read your profile: 1 saved skill, 13 characters of resume");
});

test("a failed tool shows its error and leaves the card alone", () => {
  const run = play([
    call("a", "match_skills"),
    result("a", "match_skills", match(40)),
    call("b", "match_skills"),
    result("b", "match_skills", { ok: false, error: "No quotes." }),
  ]);
  assert.equal(run.steps[1].status, "error");
  assert.equal(run.steps[1].summary, "No quotes.");
  assert.equal(run.card.match.score, 40);
});

test("a later successful match replaces the earlier one", () => {
  const run = play([
    call("a", "match_skills"),
    result("a", "match_skills", match(40)),
    call("b", "match_skills"),
    result("b", "match_skills", match(70)),
  ]);
  assert.equal(run.card.match.score, 70);
});

test("arguments that are not JSON and unknown tools are still shown", () => {
  const run = play([call("a", "nope", "{broken"), result("a", "nope", { ok: false, error: "Unknown tool" })]);
  assert.equal(run.steps[0].input, "{broken");
  assert.equal(run.steps[0].status, "error");
});

test("finishing marks a tool that was still running as stopped", () => {
  const run = finishRun(play([call("a", "get_job_page")]), { status: "cancelled" });
  assert.equal(run.status, "cancelled");
  assert.equal(run.steps[0].status, "stopped");
});

test("finishing keeps only the outcome, not the message history", () => {
  const run = finishRun(fresh(), { status: "done", answer: "ok", messages: [{ content: "SECRET" }] });
  assert.equal(run.status, "done");
  assert.doesNotMatch(JSON.stringify(run), /SECRET/);
});

test("a review stopped by the limit on calls names the limit", () => {
  const run = finishRun(play([{ type: "step_limit", maxSteps: 6 }]), { status: "step_limit" });
  assert.equal(statusText(run), "Stopped at your limit of 6 AI calls.");
  assert.equal(statusText({ status: "step_limit" }), "Stopped at your limit on AI calls.");
});
