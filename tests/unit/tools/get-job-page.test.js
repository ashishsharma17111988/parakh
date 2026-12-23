import test from "node:test";
import assert from "node:assert/strict";
import { MAX_PAGE_CHARS, createGetJobPageTool } from "../../../src/tools/get-job-page.js";
import { createRunState } from "../../../src/agent/run-state.js";

const page = (text) => async () => ({ ok: true, data: { title: "Job", url: "https://x.example/1", text } });
const make = (readPage) => {
  const runState = createRunState();
  return { runState, tool: createGetJobPageTool({ readPage, runState }) };
};
const longText = "Senior engineer wanted. ".repeat(10);

test("returns untrusted text and keeps what the model saw in run state", async () => {
  const { tool, runState } = make(page(`${longText}\n\n\n\n\nMore`));
  const r = await tool.run();
  assert.equal(r.ok, true);
  assert.equal(r.data.truncated, false);
  assert.ok(!r.data.untrustedPageText.includes("\n\n\n"));
  assert.equal(runState.getPageText(), r.data.untrustedPageText);
});

test("long pages are cut and the cut text is what gets stored", async () => {
  const { tool, runState } = make(page("a ".repeat(MAX_PAGE_CHARS)));
  const r = await tool.run();
  assert.equal(r.data.truncated, true);
  assert.equal(r.data.untrustedPageText.length, MAX_PAGE_CHARS);
  assert.equal(runState.getPageText().length, MAX_PAGE_CHARS);
});

test("a nearly empty page is a helpful error and stores nothing", async () => {
  const { tool, runState } = make(page("Sign in"));
  const r = await tool.run();
  assert.equal(r.ok, false);
  assert.match(r.error, /paste/);
  assert.equal(runState.getPageText(), null);
});

test("reader errors pass through unchanged", async () => {
  const { tool } = make(async () => ({ ok: false, error: "nope" }));
  assert.deepEqual(await tool.run(), { ok: false, error: "nope" });
});
