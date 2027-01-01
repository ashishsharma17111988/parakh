import { test } from "node:test";
import assert from "node:assert/strict";
import { createClaudeClient } from "../../../src/engine/model/claude.js";
import { createModel } from "../../../src/engine/model/providers.js";
import { LlmError, parseEvent, post, retryDelaySeconds, statusError } from "../../../src/engine/model/request.js";

const MESSAGES = [{ role: "user", content: "Hi" }];
const reply = (content) => ({ choices: [{ message: { role: "assistant", content } }] });

// A stream that arrives in awkward pieces, as a network delivers it.
function sse(events, size = 7) {
  const bytes = new TextEncoder().encode(
    events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join(""),
  );
  const body = new ReadableStream({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
      controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

// A service that answers with these in turn, and what it was asked.
function service(...answers) {
  const asked = [];
  const waits = [];
  const http = async (url, options) => {
    asked.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { asked, waits, io: { http, wait: async (seconds) => waits.push(seconds) } };
}

const failed = (status, text = "", headers = {}) => new Response(text, { status, headers });
const chat = (choice, ...answers) => {
  const net = service(...answers);
  return { net, answer: createModel(choice, net.io).chat(MESSAGES, []) };
};

test("a streamed reply is put back together, with what only that service sends", async () => {
  const signature = { google: { thought_signature: "s" } };
  const delta = (d) => ({ choices: [{ delta: d }] });
  const { net, answer } = chat(
    { provider: "openai", apiKey: "k" },
    sse([
      delta({ role: "assistant", content: null }),
      delta({ content: "Read", reasoning_details: [1] }),
      delta({ content: "ing", reasoning_details: [2] }),
      delta({
        tool_calls: [
          {
            index: 0,
            id: "a",
            type: "function",
            function: { name: "one", arguments: '{"x"' },
            extra_content: signature,
          },
        ],
      }),
      delta({ tool_calls: [{ index: 0, function: { arguments: ":1}" } }] }),
      delta({ tool_calls: [{ id: "b", function: { name: "two", arguments: "{}" } }] }),
      { usage: {} },
      "[DONE]",
    ]),
  );
  assert.deepEqual(await answer, {
    role: "assistant",
    content: "Reading",
    reasoning_details: [1, 2],
    tool_calls: [
      { id: "a", type: "function", function: { name: "one", arguments: '{"x":1}' }, extra_content: signature },
      { id: "b", type: "function", function: { name: "two", arguments: "{}" } },
    ],
  });
  assert.equal(net.asked[0].body.stream, true);
  assert.equal(net.asked[0].headers.authorization, "Bearer k");
});

test("a whole answer is read too, for a service that does not stream", async () => {
  const { answer } = chat({ provider: "ollama", model: "llama" }, Response.json(reply("Yes")));
  assert.equal((await answer).content, "Yes");
});

test("an empty or broken reply is said, not passed on", async () => {
  for (const [body, message] of [
    [sse([{ usage: {} }]), /without a message/],
    [sse(["{broken"]), /could not be read/],
    [sse([{ error: { message: "secret" } }]), /problem on its side/],
    [sse([{ choices: [{ delta: { content: "Half" } }] }]), /without a message/],
    [Response.json({}), /without a message/],
    [new Response("oops", { status: 200 }), /without a message/],
  ])
    await assert.rejects(chat({ apiKey: "k" }, body).answer, message);
});

test("each service says what is wrong in its own words, never with the key", async () => {
  for (const [choice, status, message] of [
    [{ apiKey: "sk-secret" }, 401, /OpenAI rejected the key/],
    [{ apiKey: "k", model: "my-model" }, 404, /no model called my-model/],
    [{ provider: "grok", apiKey: "k" }, 402, /Grok account is out of credit/],
    [{ provider: "compatible", model: "m", baseUrl: "https://llm.example/v1/" }, 404, /ollama pull m/],
    [{ provider: "ollama", model: "m" }, 403, /Set OLLAMA_ORIGINS/],
    [{ apiKey: "k" }, 500, /problem on its side/],
    [{ apiKey: "k" }, 418, /status 418/],
  ])
    await assert.rejects(chat(choice, failed(status, "body")).answer, (error) => {
      assert.ok(error instanceof LlmError);
      assert.doesNotMatch(error.message, /sk-secret/);
      return message.test(error.message);
    });
});

test("a refused reasoning setting is dropped, and a busy service is asked once more", async () => {
  const { net, answer } = chat(
    { apiKey: "k" },
    failed(400, "Unknown parameter: reasoningEffort"),
    failed(429, "", { "retry-after": "3" }),
    Response.json(reply("Ok")),
  );
  await answer;
  assert.equal(net.asked.length, 3);
  assert.equal("reasoning_effort" in net.asked[2].body, false);
  assert.deepEqual(net.waits, [3]);
});

test("a missing key stops before anything is sent", async () => {
  for (const choice of [{}, { provider: "claude" }, { provider: "gemini" }]) {
    const { net, answer } = chat(choice);
    await assert.rejects(answer, /key is set/);
    assert.equal(net.asked.length, 0);
  }
});

test("a choice that cannot work is refused when the client is made", () => {
  const make = (choice) => () => createModel(choice, {});
  assert.throws(make({ provider: "openrouter" }), /Choose a model for OpenRouter/);
  assert.throws(make({ provider: "compatible", model: "m" }), /service's address/);
  assert.throws(make({ provider: "compatible", model: "m", baseUrl: "http://llm.example/v1" }), /https/);
  assert.throws(make({ provider: "nope" }), /model service/);
  assert.ok(createModel({ provider: "compatible", model: "m", baseUrl: "http://localhost:1234/v1" }, {}));
});

const block = (index, content_block) => ({ type: "content_block_start", index, content_block });
const part = (index, delta) => ({ type: "content_block_delta", index, delta });
const stop = (stop_reason) => ({ type: "message_delta", delta: { stop_reason } });

test("Claude's streamed blocks are put back together and go back as they came", async () => {
  const net = service(
    failed(529),
    sse([
      { type: "message_start" },
      block(0, { type: "thinking", thinking: "", signature: "" }),
      part(0, { type: "thinking_delta", thinking: "hm" }),
      part(0, { type: "signature_delta", signature: "sig" }),
      block(1, { type: "text", text: "" }),
      part(1, { type: "text_delta", text: "Hi" }),
      part(1, { type: "citations_delta", citation: "c" }),
      block(2, { type: "tool_use", id: "t", name: "one", input: {} }),
      part(2, { type: "input_json_delta", partial_json: '{"a":' }),
      part(2, { type: "input_json_delta", partial_json: "1}" }),
      block(3, { type: "tool_use", id: "u", name: "two", input: {} }),
      { type: "ping" },
      stop("tool_use"),
    ]),
  );
  const message = await createClaudeClient({ apiKey: "k" }, net.io).chat(MESSAGES, []);
  assert.deepEqual(message.claude_content, [
    { type: "thinking", thinking: "hm", signature: "sig" },
    { type: "text", text: "Hi", citations: ["c"] },
    { type: "tool_use", id: "t", name: "one", input: { a: 1 } },
    { type: "tool_use", id: "u", name: "two", input: {} },
  ]);
  assert.equal(message.tool_calls[0].function.arguments, '{"a":1}');
  assert.equal(net.asked[1].headers["x-api-key"], "k");
});

test("a Claude reply that was cut off, broken or refused is not used", async () => {
  for (const [answers, message] of [
    [[sse([stop("max_tokens")])], /stopped before finishing \(max_tokens\)/],
    [[sse([{ type: "error" }])], /problem on its side/],
    [[failed(401)], /Anthropic rejected the key/],
    [[failed(500), failed(500)], /problem on its side/],
    [[Response.json({})], /without a message/],
  ]) {
    const net = service(...answers);
    await assert.rejects(createClaudeClient({ apiKey: "k" }, net.io).chat(MESSAGES, []), message);
  }
});

test("a service that cannot be reached, or goes silent, is said", async () => {
  await assert.rejects(chat({ apiKey: "k" }, new TypeError("boom")).answer, /could not be reached/);
  const silent = (_url, { signal }) =>
    new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  await assert.rejects(
    post({ http: silent, url: "u", headers: {}, body: {}, seconds: 0.01, service: "OpenAI", unreachable: "no" }),
    /did not answer within 0\.01 seconds/,
  );
});

test("small rules", () => {
  assert.equal(retryDelaySeconds(failed(429)), 2);
  assert.equal(retryDelaySeconds(failed(429, "", { "retry-after": "99" })), 10);
  assert.equal(statusError("S", 401, { 401: "Mine." }).message, "Mine.");
  assert.deepEqual(parseEvent("{}", "S"), {});
});
