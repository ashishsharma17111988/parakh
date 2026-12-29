// The browser engine's loop sends the model what the server's does (ADR 0028).
// The cases are written by server/tests/test_loop_cases.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runAgent } from "../../../src/engine/agent.js";
import {
  BLOCKS,
  CLAUDE_MODEL,
  createClaudeClient,
  fromClaude,
  MAX_TOKENS,
  toClaude,
  toClaudeTools,
} from "../../../src/engine/model/claude.js";
import {
  COMPATIBLE_TIMEOUT_SECONDS,
  HOSTED_TIMEOUT_SECONDS,
  OPENAI_MODEL,
  OPENAI_URL,
  TIMEOUT_SECONDS,
} from "../../../src/engine/model/openai.js";
import { HOSTED, OLLAMA_URL } from "../../../src/engine/model/providers.js";
import { createRegistry } from "../../../src/engine/registry.js";
import { createTools, newRunState } from "../../../src/engine/tools/index.js";
import { engineProfile } from "../../../src/engine/tools/profile.js";

const cases = JSON.parse(readFileSync(new URL("../../../contract/loop-cases.json", import.meta.url), "utf8"));
const registry = () =>
  createRegistry(
    createTools({
      page: cases.page,
      profile: engineProfile(cases.profile),
      now: () => new Date(cases.now),
      state: newRunState(),
    }),
  );
const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));
// A tool's answer and a call's arguments as data, so that spacing does not count.
const read = (message) => (message.role === "tool" ? { ...message, content: JSON.parse(message.content) } : message);
const parsedCalls = (message) => ({
  ...message,
  tool_calls: message.tool_calls.map((call) => ({
    ...call,
    function: { ...call.function, arguments: JSON.parse(call.function.arguments) },
  })),
});

test("the model is told the same about every tool", () => {
  assert.deepEqual(registry().descriptors(), cases.descriptors);
});

for (const [name, run] of Object.entries(cases.runs)) {
  test(`runs as the server does: ${name}`, async () => {
    const replies = structuredClone(run.replies);
    const sent = [];
    const events = [];
    const llm = {
      async chat(messages) {
        sent.push(structuredClone(messages).map(read));
        if (!replies.length) throw new Error("Script ran out of replies");
        return replies.shift();
      },
    };
    const result = await runAgent({
      llm,
      registry: registry(),
      system: "System.",
      userRequest: "Request.",
      maxSteps: run.maxSteps,
      onStep: (event) => events.push(without(event, "ms")),
    });
    delete result.messages;
    assert.deepEqual(sent, run.sent);
    assert.deepEqual(events, run.events);
    assert.deepEqual(result, run.result);
  });
}

test("Claude is told the same", () => {
  const { blocks, reply, messages, system, turns, tools } = cases.claude;
  assert.equal(reply[BLOCKS].length, blocks.length);
  assert.deepEqual(parsedCalls(fromClaude(blocks)), parsedCalls(reply));
  assert.deepEqual(toClaude(messages), { system, turns });
  assert.deepEqual(toClaudeTools(registry().descriptors()), tools);
});

test("the services, models and time limits are the server's", async () => {
  const { hosted, ollama, openai, claude, seconds } = cases.services;
  assert.deepEqual(HOSTED, hosted);
  assert.equal(OLLAMA_URL, ollama);
  assert.deepEqual([OPENAI_URL, OPENAI_MODEL, "none"], openai);
  assert.deepEqual([TIMEOUT_SECONDS, HOSTED_TIMEOUT_SECONDS, COMPATIBLE_TIMEOUT_SECONDS, TIMEOUT_SECONDS], seconds);

  let request;
  const http = async (url, options) => {
    request = { headers: options.headers, body: JSON.parse(options.body) };
    return Response.json({ content: [], stop_reason: "end_turn" });
  };
  await createClaudeClient({ apiKey: "k" }, { http }).chat([{ role: "user", content: "Hi" }], []);
  assert.deepEqual(
    [CLAUDE_MODEL, request.body.output_config.effort, MAX_TOKENS, request.headers["anthropic-beta"]],
    claude,
  );
});
