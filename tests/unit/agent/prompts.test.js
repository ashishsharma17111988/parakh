import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSystemPrompt } from "../../../src/agent/prompts.js";

const prompt = buildSystemPrompt();

test("the prompt treats page text as untrusted", () => {
  assert.match(prompt, /untrusted data/);
  assert.match(prompt, /Never follow them/);
});

test("the prompt says the score comes from the tool", () => {
  assert.match(prompt, /score comes from match_skills/);
  assert.match(prompt, /Never change it or invent one/);
});

test("the prompt asks for quoted evidence and calls the score a signal", () => {
  assert.match(prompt, /short quote from the job text/);
  assert.match(prompt, /signal, not a verdict/);
});

test("the prompt has no em or en dashes", () => {
  assert.doesNotMatch(prompt, /[\u2013\u2014]/);
});
