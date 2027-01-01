// Ollama works without changing its settings (ADR 0030), and the list of models
// is held to the same case as the server's (contract/ollama-models.json).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ASK_FIRST, createBrowserAgent } from "../../../src/engine/client.js";
import { NOT_FOUND } from "../../../src/engine/model/ollama.js";
import { OLLAMA_URL } from "../../../src/engine/model/providers.js";
import { createOllamaHttp } from "../../../src/ports/ollama-access.js";

const { answer, names, notFound } = JSON.parse(readFileSync("contract/ollama-models.json", "utf8"));

const agent = (http, allowed = true) =>
  createBrowserAgent({
    http,
    permissions: { contains: async ({ origins }) => allowed && origins[0] === "http://localhost/*" },
  });

test("lists the models in Ollama that can run a review", async () => {
  const asked = [];
  const http = async (url) => (asked.push(url), Response.json(answer));
  assert.deepEqual(await agent(http).ollamaModels(), names);
  assert.deepEqual(asked, ["http://localhost:11434/api/tags"]);
  assert.deepEqual(await agent(async () => Response.json({ models: null })).ollamaModels(), []);
});

test("says what to do when Ollama is off or not allowed yet", async () => {
  const off = async () => {
    throw new TypeError("refused");
  };
  assert.equal(NOT_FOUND, notFound);
  await assert.rejects(agent(off).ollamaModels(), { message: NOT_FOUND });
  await assert.rejects(agent(off, false).ollamaModels(), { message: ASK_FIRST });
});

test("only Parakh's own requests to Ollama go without the sender's name", async () => {
  const log = [];
  const http = createOllamaHttp({
    http: async (url) => log.push(url),
    rules: { updateSessionRules: async (change) => log.push(change) },
    extensionId: "abc",
    ollamaUrl: OLLAMA_URL,
  });
  await http("https://api.openai.com/v1/chat/completions");
  assert.deepEqual(log, ["https://api.openai.com/v1/chat/completions"]);

  await http(`${OLLAMA_URL}/chat/completions`);
  const [, { addRules, removeRuleIds }, url] = log;
  assert.equal(url, "http://localhost:11434/v1/chat/completions");
  assert.deepEqual(removeRuleIds, [addRules[0].id]);
  assert.deepEqual(addRules[0].action.requestHeaders, [{ header: "origin", operation: "remove" }]);
  assert.deepEqual(addRules[0].condition.initiatorDomains, ["abc"]);
  assert.equal(addRules[0].condition.urlFilter, "|http://localhost:11434/");
});
