import { test } from "node:test";
import assert from "node:assert/strict";
import { runAgent, MAX_TOOL_CALLS_PER_STEP } from "../../../src/agent/loop.js";
import { createRegistry } from "../../../src/agent/registry.js";
import { callTools, say, scriptedLlm } from "../../helpers/fake-llm.js";

const adder = {
  descriptor: {
    name: "add",
    description: "Add two numbers.",
    parameters: {
      type: "object",
      required: ["a", "b"],
      properties: { a: { type: "number" }, b: { type: "number" } },
    },
  },
  run: ({ a, b }) => ({ ok: true, data: { sum: a + b } }),
};

const registry = createRegistry([adder]);
const base = { registry, system: "SYSTEM", userRequest: "REQUEST" };

function collect() {
  const events = [];
  return { events, onStep: (event) => events.push(event) };
}

test("a reply with no tool calls ends the run with its answer", async () => {
  const llm = scriptedLlm([say("All done.")]);
  const result = await runAgent({ ...base, llm });
  assert.equal(result.status, "done");
  assert.equal(result.answer, "All done.");
  assert.equal(llm.calls.length, 1);
});

test("three tool calls take four model calls, and each call carries the whole history", async () => {
  const llm = scriptedLlm([
    callTools(["add", { a: 1, b: 2 }]),
    callTools(["add", { a: 3, b: 4 }]),
    callTools(["add", { a: 5, b: 6 }]),
    say("Sums are 3, 7 and 11."),
  ]);
  const result = await runAgent({ ...base, llm });

  assert.equal(result.status, "done");
  assert.deepEqual(llm.calls.map((c) => c.messages.length), [2, 4, 6, 8]);

  // Each call starts with exactly what the previous call received.
  for (let i = 1; i < llm.calls.length; i++) {
    const before = llm.calls[i - 1].messages;
    assert.deepEqual(llm.calls[i].messages.slice(0, before.length), before);
  }

  // The newest call holds the system message, the request, every reply and every result.
  const last = llm.calls[3].messages;
  assert.deepEqual(last.map((m) => m.role), ["system", "user", "assistant", "tool", "assistant", "tool", "assistant", "tool"]);
  assert.equal(last[0].content, "SYSTEM");
  assert.equal(last[1].content, "REQUEST");
  assert.equal(last[3].content, JSON.stringify({ ok: true, data: { sum: 3 } }));
  assert.equal(last[5].content, JSON.stringify({ ok: true, data: { sum: 7 } }));
  assert.equal(last[7].content, JSON.stringify({ ok: true, data: { sum: 11 } }));
});

test("every tool result points at the call it answers", async () => {
  const llm = scriptedLlm([callTools(["add", { a: 1, b: 1 }], ["add", { a: 2, b: 2 }]), say("ok")]);
  const result = await runAgent({ ...base, llm });
  const assistant = result.messages[2];
  const tools = result.messages.filter((m) => m.role === "tool");
  assert.deepEqual(tools.map((m) => m.tool_call_id), assistant.tool_calls.map((c) => c.id));
});

test("the model receives the tool descriptors on every call", async () => {
  const llm = scriptedLlm([callTools(["add", { a: 1, b: 1 }]), say("ok")]);
  await runAgent({ ...base, llm });
  for (const call of llm.calls) assert.equal(call.tools[0].function.name, "add");
});

test("steps are reported in order", async () => {
  const { events, onStep } = collect();
  const llm = scriptedLlm([callTools(["add", { a: 1, b: 2 }]), say("Three.")]);
  await runAgent({ ...base, llm, onStep });
  assert.deepEqual(events.map((e) => e.type), ["model", "tool_call", "tool_result", "model", "final"]);
  assert.equal(events[1].name, "add");
  assert.deepEqual(events[2].result, { ok: true, data: { sum: 3 } });
  assert.equal(events[4].answer, "Three.");
});

test("an unknown tool is reported to the model, which can recover", async () => {
  const llm = scriptedLlm([callTools(["missing", {}]), callTools(["add", { a: 1, b: 2 }]), say("Recovered.")]);
  const result = await runAgent({ ...base, llm });
  assert.equal(result.status, "done");
  const firstResult = JSON.parse(llm.calls[1].messages.at(-1).content);
  assert.equal(firstResult.ok, false);
  assert.match(firstResult.error, /Unknown tool "missing"/);
});

test("bad arguments are reported to the model, which can retry", async () => {
  const llm = scriptedLlm([callTools(["add", { a: "x" }]), callTools(["add", { a: 1, b: 2 }]), say("Fixed.")]);
  const result = await runAgent({ ...base, llm });
  assert.equal(result.status, "done");
  assert.match(JSON.parse(llm.calls[1].messages.at(-1).content).error, /Invalid arguments/);
});

test("the step limit stops a model that never finishes", async () => {
  const { events, onStep } = collect();
  const forever = Array.from({ length: 10 }, () => callTools(["add", { a: 1, b: 1 }]));
  const llm = scriptedLlm(forever);
  const result = await runAgent({ ...base, llm, onStep, maxSteps: 3 });
  assert.equal(result.status, "step_limit");
  assert.equal(llm.calls.length, 3);
  assert.equal(events.at(-1).type, "step_limit");
});

test("a model failure ends the run with the error and keeps the steps so far", async () => {
  const { events, onStep } = collect();
  const llm = scriptedLlm([callTools(["add", { a: 1, b: 2 }]), new Error("OpenAI says no")]);
  const result = await runAgent({ ...base, llm, onStep });
  assert.equal(result.status, "error");
  assert.equal(result.error, "OpenAI says no");
  assert.equal(events.at(-1).type, "error");
  assert.ok(events.some((e) => e.type === "tool_result"));
});

test("extra tool calls in one reply are refused but still answered", async () => {
  const calls = Array.from({ length: MAX_TOOL_CALLS_PER_STEP + 2 }, () => ["add", { a: 1, b: 1 }]);
  const llm = scriptedLlm([callTools(...calls), say("done")]);
  const result = await runAgent({ ...base, llm });
  const tools = result.messages.filter((m) => m.role === "tool");
  assert.equal(tools.length, calls.length);
  const refused = tools.slice(MAX_TOOL_CALLS_PER_STEP).map((m) => JSON.parse(m.content));
  assert.ok(refused.every((r) => r.ok === false && /Too many tool calls/.test(r.error)));
});

test("a listener that throws does not break the run", async () => {
  const llm = scriptedLlm([say("Fine.")]);
  const result = await runAgent({
    ...base,
    llm,
    onStep: () => {
      throw new Error("ui crashed");
    },
  });
  assert.equal(result.status, "done");
});

test("the model gets a copy of the history, so it cannot change the run", async () => {
  const llm = {
    async chat({ messages }) {
      messages.length = 0;
      return say("ok");
    },
  };
  const result = await runAgent({ ...base, llm });
  assert.equal(result.messages.length, 3);
});

test("a model reply with no content still ends the run", async () => {
  const llm = scriptedLlm([{ role: "assistant", content: null }]);
  const result = await runAgent({ ...base, llm });
  assert.equal(result.status, "done");
  assert.equal(result.answer, "");
});

test("a cancelled signal ends the run before the next model call or tool", async () => {
  const abort = new AbortController();
  const llm = scriptedLlm([callTools(["add", { a: 1, b: 2 }], ["add", { a: 3, b: 4 }]), say("never sent")]);
  const { events, onStep } = collect();
  const stopAfterFirstTool = (event) => {
    onStep(event);
    if (event.type === "tool_result") abort.abort();
  };
  const result = await runAgent({ ...base, llm, onStep: stopAfterFirstTool, signal: abort.signal });
  assert.equal(result.status, "cancelled");
  assert.equal(llm.calls.length, 1);
  assert.equal(events.filter((event) => event.type === "tool_result").length, 1);
});

test("a model call that fails because of a cancel is not reported as an error", async () => {
  const abort = new AbortController();
  const llm = { chat: async () => { abort.abort(); throw new Error("aborted"); } };
  const { events, onStep } = collect();
  const result = await runAgent({ ...base, llm, onStep, signal: abort.signal });
  assert.equal(result.status, "cancelled");
  assert.deepEqual(events, []);
});

test("model events say how many messages were sent", async () => {
  const llm = scriptedLlm([callTools(["add", { a: 1, b: 2 }]), say("3")]);
  const { events, onStep } = collect();
  await runAgent({ ...base, llm, onStep });
  assert.deepEqual(events.filter((event) => event.type === "model").map((event) => event.sent), [2, 4]);
});
