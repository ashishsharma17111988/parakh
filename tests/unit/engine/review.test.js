// A review and the connection check, held to the server's (ADR 0028), and the
// browser engine answering the calls the extension makes of the server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guideFrom } from "../../../scripts/tool-guide.mjs";
import { createBrowserAgent, STOPPED } from "../../../src/engine/client.js";
import { checkModel, NO_PING_ERROR, PING, PING_MESSAGES } from "../../../src/engine/connection.js";
import { SYSTEM_PROMPT } from "../../../src/engine/prompts.js";
import { runReview } from "../../../src/engine/review.js";
import { TOOL_GUIDE } from "../../../src/engine/tool-guide.js";
import { createAgent, ENGINE } from "../../../src/ports/agent.js";
import { CALL_LIMIT } from "../../../src/tools/call-limit.js";

const read = (url) => readFileSync(new URL(url, import.meta.url), "utf8");
const cases = JSON.parse(read("../../../contract/loop-cases.json"));
const parsed = (message) => (message.role === "tool" ? { ...message, content: JSON.parse(message.content) } : message);
const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));

test("the model gets the server's instructions and tool guide", () => {
  assert.equal(TOOL_GUIDE, guideFrom(read("../../../server/parakh/SKILL.md")), "run node scripts/tool-guide.mjs");
  assert.equal(SYSTEM_PROMPT, cases.system);
  assert.deepEqual([CALL_LIMIT.least, CALL_LIMIT.usual, CALL_LIMIT.most], cases.calls);
});

for (const [name, expected] of Object.entries(cases.reviews)) {
  test(`reviews as the server does: ${name}`, async () => {
    const replies = structuredClone(expected.replies);
    const sent = [];
    const events = [];
    const llm = {
      async chat(messages) {
        sent.push(structuredClone(messages).map(parsed));
        return replies.shift();
      },
    };
    const result = await runReview({
      page: cases.page,
      profile: cases.profile,
      llm,
      maxCalls: CALL_LIMIT.usual,
      now: () => new Date(cases.now),
      onStep: (event) => events.push(without(event, "ms")),
    });
    assert.deepEqual(sent, expected.sent);
    assert.deepEqual(events, expected.events);
    assert.deepEqual(without(result, "messages"), expected.result);
  });
}

test("the connection check asks what the server asks, and wants a tool call", async () => {
  assert.deepEqual(PING, cases.connection.tool);
  assert.deepEqual(PING_MESSAGES, cases.connection.messages);
  await checkModel({ chat: async () => ({ tool_calls: [{}] }) });
  await assert.rejects(checkModel({ chat: async () => ({ content: "hi" }) }), { message: NO_PING_ERROR });
});

const CHOICE = { provider: "openai", apiKey: "k" };
const reply = (message) => Response.json({ choices: [{ message: { role: "assistant", ...message } }] });
const asksFor = (name) => ({
  content: null,
  tool_calls: [{ id: name, type: "function", function: { name, arguments: "{}" } }],
});
const review = { page: cases.page, profile: cases.profile, model: CHOICE, maxCalls: CALL_LIMIT.least };

async function finished(agent, id) {
  for (;;) {
    const job = await agent.get(id);
    if (job.status !== "running") return job;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

test("a review is added, read until it ends, then forgotten", async () => {
  const answers = [asksFor("get_job_page"), { content: "Done." }];
  const agent = createAgent("browser");
  const real = globalThis.fetch;
  globalThis.fetch = async () => reply(answers.shift());
  try {
    const { id } = await agent.add(review);
    const job = await finished(agent, id);
    assert.equal(job.status, "done");
    assert.equal(job.error, null);
    assert.deepEqual(
      job.events.map((event) => event.type),
      ["model", "tool_call", "tool_result", "model", "final"],
    );
    await assert.rejects(agent.get(id), /no longer here/);
  } finally {
    globalThis.fetch = real;
  }
});

test("cancelling ends the call to the model", async () => {
  let signal;
  const http = (_url, options) => {
    signal = options.signal;
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  };
  const agent = createBrowserAgent({ http });
  const { id } = await agent.add(review);
  assert.deepEqual(await agent.cancel(id), { status: "cancelled" });
  assert.equal(signal.aborted, true);
  await assert.rejects(agent.cancel(id), /no longer here/);
  await assert.rejects(agent.get(id), /no longer here/);
});

test("a crash is said without its details", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const agent = createBrowserAgent({ http: async () => reply({ content: "" }) });
  const { id } = await agent.add({ ...review, page: null });
  const job = await finished(agent, id);
  assert.deepEqual([job.status, job.error], ["error", STOPPED]);
  assert.deepEqual(logged.mock.calls[0].arguments, ["Review failed: TypeError"]);
});

test("the connection is tested with the chosen model", async () => {
  const agent = createBrowserAgent({ http: async () => reply(asksFor("ping")) });
  assert.deepEqual(await agent.testConnection({ model: CHOICE }), { ok: true });
  await assert.rejects(agent.testConnection(), /No OpenAI key is set/);
});

test("details, skills and resume lines use the chosen model", async () => {
  const agent = createBrowserAgent({ http: async () => reply({ content: "No." }) });
  const profile = { resumeText: "Kafka" };
  await assert.rejects(agent.draftDetails({ profile, model: CHOICE }), /did not draft anything/);
  await assert.rejects(agent.findSkills({ profile, model: CHOICE }), /did not return a list/);
  await assert.rejects(
    agent.suggest({ skill: "Kafka", done: "Ran Kafka at work", model: CHOICE }),
    /did not return a line/,
  );
  const fields = [{ id: "f1", label: "Why us?", type: "textarea", options: [], filled: false }];
  const planned = await agent.fillForm({ fields, profile, useAi: true, model: CHOICE });
  assert.deepEqual(planned, { plan: [], left: ["f1"], askable: [], asked: ["f1"], note: null });
});

test("the extension is built for the server unless asked otherwise", () => {
  assert.equal(ENGINE, "server");
  assert.ok(createAgent().testConnection);
});
