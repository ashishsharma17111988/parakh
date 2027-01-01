import { test } from "node:test";
import assert from "node:assert/strict";
import { createAgentServer } from "../../../src/ports/agent-server.js";

test("adds, reads and cancels reviews on this computer", async () => {
  const calls = [];
  const server = createAgentServer({
    fetchFn: async (url, options) => (
      calls.push([options.method, url, options.body]),
      { ok: true, json: async () => ({ id: "a b" }) }
    ),
  });
  await server.add({ page: {} });
  await server.get("a b");
  await server.cancel("a b");
  assert.deepEqual(calls, [
    ["POST", "http://127.0.0.1:8000/reviews", '{"page":{}}'],
    ["GET", "http://127.0.0.1:8000/reviews/a%20b", undefined],
    ["DELETE", "http://127.0.0.1:8000/reviews/a%20b", undefined],
  ]);
});

test("asks the server for the models in Ollama", async () => {
  const fetchFn = async (url) => ({ ok: true, json: async () => ({ models: [url] }) });
  assert.deepEqual(await createAgentServer({ fetchFn }).ollamaModels(), ["http://127.0.0.1:8000/ollama/models"]);
});

test("says plainly when the server is off or refuses", async () => {
  const off = createAgentServer({
    fetchFn: async () => {
      throw new TypeError("refused");
    },
  });
  await assert.rejects(off.get("x"), /server is not running/);
  for (const [status, words] of [
    [429, /too many reviews/],
    [404, /no longer has/],
    [500, /status 500/],
  ]) {
    const server = createAgentServer({ fetchFn: async () => ({ ok: false, status }) });
    await assert.rejects(server.get("x"), words);
  }
});
