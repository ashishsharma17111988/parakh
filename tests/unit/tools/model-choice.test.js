import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SERVICES,
  dataNote,
  formToChoice,
  modelField,
  saveModelChoice,
  offeredModels,
} from "../../../src/tools/model-choice.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

test("a saved key stays only while it would go to the same place", () => {
  const saved = { provider: "compatible", baseUrl: "https://a.example/v1", model: "m", apiKey: "secret" };
  const form = { provider: "compatible", baseUrl: "https://a.example/v1", model: "other", apiKey: "" };
  assert.equal(formToChoice(form, saved).choice.apiKey, "secret");
  assert.equal(formToChoice({ ...form, baseUrl: "https://b.example/v1" }, saved).choice.apiKey, "");
  assert.equal(formToChoice({ provider: "openai" }, saved).choice.apiKey, "");
});

test("fields a service does not use are dropped, and bad ones are named", () => {
  assert.deepEqual(
    formToChoice({ provider: "ollama", model: " llama3.2 ", apiKey: "x", baseUrl: "https://evil.example" }, null)
      .choice,
    { provider: "ollama", model: "llama3.2", baseUrl: "", apiKey: "" },
  );
  assert.deepEqual(formToChoice({ provider: "compatible", baseUrl: "http://models.example/v1" }, null).errors, [
    "Enter the model name.",
    "The service address must start with https:// unless it is on this computer.",
  ]);
  assert.deepEqual(formToChoice({ provider: "" }, null), { ok: true, choice: null });
});

test("a request carries the choice only when one is saved", async () => {
  const storage = memoryStorage({});
  assert.deepEqual(await modelField(storage), {});
  await saveModelChoice(storage, { provider: "claude" });
  assert.deepEqual(await modelField(storage), { model: { provider: "claude" } });
  await saveModelChoice(storage, null);
  assert.deepEqual(await modelField(storage), {});
});

test("Grok and Gemini need only a key, OpenRouter also a model, and none takes an address", () => {
  for (const provider of ["grok", "gemini"]) {
    const { choice } = formToChoice({ provider, apiKey: " k ", baseUrl: "https://evil.example" }, null);
    assert.deepEqual(choice, { provider, model: "", baseUrl: "", apiKey: "k" });
  }
  assert.deepEqual(formToChoice({ provider: "openrouter", apiKey: "k" }, null).errors, ["Enter the model name."]);
});

test("a key saved for Grok is not kept for Gemini", () => {
  const saved = { provider: "grok", model: "", baseUrl: "", apiKey: "secret" };
  assert.equal(formToChoice({ provider: "grok" }, saved).choice.apiKey, "secret");
  assert.equal(formToChoice({ provider: "gemini" }, saved).choice.apiKey, "");
});

test("OpenAI takes an optional model name", () => {
  assert.equal(formToChoice({ provider: "openai", model: " gpt-other " }, null).choice.model, "gpt-other");
  assert.equal(formToChoice({ provider: "openai", model: "" }, null).ok, true);
});

test("every service that gets data is named, with what it gets, before saving", () => {
  for (const [provider, { sendsTo }] of Object.entries(SERVICES)) {
    if (!sendsTo) continue;
    const note = dataNote(provider);
    for (const part of [sendsTo, "job page", "LinkedIn profile", "details", "questions on a form", "if you agree"])
      assert.ok(note.includes(part), `${provider}: ${part}`);
  }
  assert.match(dataNote("ollama"), /stays on this computer, unless .* cloud models/);
  assert.equal(dataNote(""), "");
});

test("nobody is asked to change Ollama's settings files", () => {
  assert.doesNotMatch(SERVICES.ollama.steps.join(" "), /OLLAMA_ORIGINS|environment variable/);
});

test("a model in Ollama is picked from a list, and a saved one is never swapped for another", () => {
  const installed = ["qwen3:8b", "llama3.2:latest"];
  assert.deepEqual(offeredModels(installed, ""), { names: installed, chosen: "qwen3:8b" });
  assert.deepEqual(offeredModels(installed, "llama3.2"), { names: installed, chosen: "llama3.2:latest" });
  assert.deepEqual(offeredModels(installed, "removed"), { names: ["", ...installed], chosen: "" });
});
