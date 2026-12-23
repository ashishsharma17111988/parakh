import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { LlmError, createOpenAiClient } from "../../../src/ports/openai.js";

const KEY = "sk-test-0123456789abcdefghij";
const reply = { choices: [{ message: { role: "assistant", content: "hi" } }] };

// A local stand in for OpenAI. `script` is a list of handlers, one per request.
async function fakeServer(script) {
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
      (script[seen.length - 1] ?? script.at(-1))(res);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  server.unref(); // a failing test must not keep the process alive
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  return { seen, baseUrl, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

const json = (status, body, headers = {}) => (res) => {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(body));
};

const make = (server, extra = {}) =>
  createOpenAiClient({ getKey: async () => KEY, baseUrl: server.baseUrl, sleep: async () => {}, ...extra });

const input = { messages: [{ role: "user", content: "hello" }], tools: [{ type: "function", function: { name: "t" } }] };

async function errorOf(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  assert.fail("expected an error");
}

test("sends the full history and tools with the key, returns the message", async () => {
  const server = await fakeServer([json(200, reply)]);
  const message = await make(server, { model: "gpt-test" }).chat(input);
  assert.equal(message.content, "hi");
  assert.equal(server.seen[0].url, "/v1/chat/completions");
  assert.equal(server.seen[0].auth, `Bearer ${KEY}`);
  assert.deepEqual(server.seen[0].body, { model: "gpt-test", reasoning_effort: "none", ...input });
  await server.close();
});

test("one retry on 429 then success", async () => {
  const sleeps = [];
  const server = await fakeServer([json(429, {}, { "retry-after": "3" }), json(200, reply)]);
  const message = await make(server, { sleep: async (ms) => sleeps.push(ms) }).chat(input);
  assert.equal(message.content, "hi");
  assert.equal(server.seen.length, 2);
  assert.deepEqual(sleeps, [3000]);
  await server.close();
});

test("a long retry-after is capped", async () => {
  const sleeps = [];
  const server = await fakeServer([json(429, {}, { "retry-after": "999" }), json(200, reply)]);
  await make(server, { sleep: async (ms) => sleeps.push(ms) }).chat(input);
  assert.deepEqual(sleeps, [10000]);
  await server.close();
});

test("two 429s in a row give a helpful error after exactly two requests", async () => {
  const server = await fakeServer([json(429, {})]);
  const error = await errorOf(make(server).chat(input));
  assert.equal(error.code, "http_429");
  assert.match(error.message, /billing/);
  assert.equal(server.seen.length, 2);
  await server.close();
});

test("errors are mapped by status and never echo the key or the response body", async () => {
  for (const [status, pattern] of [[401, /rejected the key/], [404, /model/], [500, /its side/], [418, /status 418/]]) {
    const server = await fakeServer([json(status, { error: { message: `Incorrect API key provided: ${KEY}` } })]);
    const error = await errorOf(make(server).chat(input));
    assert.ok(error instanceof LlmError);
    assert.match(error.message, pattern);
    assert.ok(!error.message.includes(KEY) && !error.message.includes("sk-"), error.message);
    await server.close();
  }
});

test("a slow server times out", async () => {
  const server = await fakeServer([() => {}]);
  const error = await errorOf(make(server, { timeoutMs: 50 }).chat(input));
  assert.equal(error.code, "timeout");
  await server.close();
});

test("an unreachable server gives a network error", async () => {
  const server = await fakeServer([json(200, reply)]);
  const url = server.baseUrl;
  await server.close();
  const error = await errorOf(make({ baseUrl: url }).chat(input));
  assert.equal(error.code, "network");
  assert.ok(!error.message.includes(KEY));
});

test("bad replies are reported", async () => {
  for (const body of [{}, { choices: [] }, { choices: [{ message: { role: "user" } }] }]) {
    const server = await fakeServer([json(200, body)]);
    assert.equal((await errorOf(make(server).chat(input))).code, "bad_response");
    await server.close();
  }
  const server = await fakeServer([(res) => { res.writeHead(200); res.end("not json"); }]);
  assert.equal((await errorOf(make(server).chat(input))).code, "bad_response");
  await server.close();
});

test("no saved key gives a helpful error without any request", async () => {
  const server = await fakeServer([json(200, reply)]);
  const error = await errorOf(createOpenAiClient({ getKey: async () => undefined, baseUrl: server.baseUrl }).chat(input));
  assert.equal(error.code, "no_key");
  assert.match(error.message, /settings/);
  assert.equal(server.seen.length, 0);
  await server.close();
});

test("cancelling stops the request that is under way", async () => {
  const abort = new AbortController();
  const server = await fakeServer([() => abort.abort()]);
  const error = await errorOf(make(server).chat({ ...input, signal: abort.signal }));
  assert.equal(error.code, "cancelled");
  await server.close();
});
