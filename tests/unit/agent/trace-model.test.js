import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, newRun, withRun } from "../../../src/agent/run-view.js";
import { formatMs, listReviews, timings, titleOf, toTree } from "../../../src/trace/trace-model.js";

const run = (id, startedAt, card = {}) => ({ id, startedAt, status: "done", steps: [{ kind: "model" }], card });
const job = { job: { url: "https://x.example/1", title: "Page title" } };

test("reviews are newest first and numbered per job", () => {
  const history = [run("b", "2026-01-02", job), run("a", "2026-01-01", job)];
  const current = run("c", "2026-01-03", { job: { title: "Pasted job" } });
  assert.deepEqual(
    listReviews(history, current).map(({ run: { id }, number }) => [id, number]),
    [
      ["c", 1],
      ["b", 2],
      ["a", 1],
    ],
  );
});

test("the review on screen is not listed twice, or when it holds no steps", () => {
  const history = [run("a", "2026-01-01")];
  assert.equal(listReviews(history, history[0]).length, 1);
  assert.equal(listReviews(history, { ...run("b", "2026-01-02"), steps: [] }).length, 1);
  assert.equal(listReviews(history, undefined).length, 1);
});

test("a review is named by its posting, then the page, then plainly", () => {
  assert.equal(titleOf({ card: { posting: { title: "Engineer", company: "Acme" } } }), "Engineer, Acme");
  assert.equal(titleOf({ card: { posting: { title: "Engineer" } } }), "Engineer");
  assert.equal(titleOf({ card: job }), "Page title");
  assert.equal(titleOf({ card: {} }), "Job page");
});

test("tool calls sit under the model call that asked, with the server's times", () => {
  const events = [
    { type: "model", step: 1, sent: 2, ms: 1500, message: { tool_calls: [{ function: { name: "get_job_page" } }] } },
    { type: "tool_call", id: "t1", name: "get_job_page", arguments: "{}" },
    { type: "tool_result", id: "t1", name: "get_job_page", ms: 4, result: { ok: false, error: "no page" } },
    { type: "model", step: 2, sent: 4, ms: 500, message: { content: "done" } },
  ];
  const { steps } = events.reduce(applyEvent, newRun({ id: "r", startedAt: "2026-01-01" }));
  assert.deepEqual(
    toTree(steps).map(({ model, tools }) => [model.step, tools.map((tool) => tool.name)]),
    [
      [1, ["get_job_page"]],
      [2, []],
    ],
  );
  assert.deepEqual(timings(steps), {
    total: 2004,
    longest: 1500,
    text: "2 model calls took 2.0 s. 1 tool call took 4 ms.",
  });
});

test("a call still running has no time", () => {
  assert.equal(formatMs(undefined), "");
});

test("the trace keeps the last ten reviews, each once", () => {
  let history = [];
  for (let n = 0; n < 12; n++) history = withRun(history, { id: n });
  history = withRun(history, { id: 5 });
  assert.equal(history.length, 10);
  assert.deepEqual(history.slice(0, 2), [{ id: 5 }, { id: 11 }]);
});
