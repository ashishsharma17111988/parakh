import { parseCallLimit, readCallLimit, saveCallLimit } from "../tools/call-limit.js";
import {
  SERVICES,
  dataNote,
  formToChoice,
  readModelChoice,
  saveModelChoice,
  setupSteps,
} from "../tools/model-choice.js";
import { dots, el } from "../ui/dom.js";

export function createModelForm({ $, say, storage, server, guard, backToList, engine, origin }) {
  // The connection line is grey while testing, then green or red with a mark, so
  // the outcome does not rest on colour alone.
  function sayConnection(text, tone = "note") {
    $("model-status").className = tone;
    say("model-status", text);
  }

  const MODEL_PLACEHOLDERS = {
    openai: "gpt-6-luna",
    grok: "grok-4.7",
    gemini: "gemini-3.8-flash",
    openrouter: "company/model",
  };
  const MODEL_HINTS = {
    openai: "Optional. Leave it empty to use gpt-6-luna. The model must support tools.",
    claude: "Optional. Leave it empty to use the usual Claude model.",
    grok: "Optional. Leave it empty to use grok-4.7. The model must support tools.",
    gemini: "Optional. Leave it empty to use gemini-3.8-flash. The model must support tools.",
    openrouter: "The company, a slash, then the model, as openrouter.ai/models shows it.",
    ollama: "For example llama3.2",
  };

  // Only the fields the chosen service uses are shown.
  function showModelFields() {
    const provider = $("model-provider").value;
    for (const part of document.querySelectorAll("[data-field]"))
      part.hidden = !SERVICES[provider].fields.includes(part.dataset.field);
    say("model-hint", MODEL_HINTS[provider] ?? "");
    $("model-model").placeholder = MODEL_PLACEHOLDERS[provider] ?? "";
    say("model-goes-to", dataNote(provider));
    const steps = setupSteps(provider, { engine, origin });
    $("model-steps").replaceChildren(...steps.map((step) => el("li", step)));
    $("model-steps").hidden = steps.length === 0;
  }

  // The saved key is never put back into the page.
  async function loadModel() {
    const choice = await readModelChoice(storage);
    $("model-provider").value = choice?.provider ?? "";
    $("model-model").value = choice?.model ?? "";
    $("model-baseUrl").value = choice?.baseUrl ?? "";
    $("model-apiKey").value = "";
    $("model-apiKey").placeholder = choice?.apiKey ? "A key is saved. Type to replace it." : "";
    $("model-calls").value = await readCallLimit(storage);
    showModelFields();
  }

  // Only the browser engine calls the service from here, so only it has to ask.
  const askAccess = () =>
    server.askAccess?.({ provider: $("model-provider").value, baseUrl: $("model-baseUrl").value });

  async function readModelForm() {
    const form = Object.fromEntries(
      ["provider", "model", "baseUrl", "apiKey"].map((name) => [name, $(`model-${name}`).value]),
    );
    const model = formToChoice(form, await readModelChoice(storage));
    const calls = parseCallLimit($("model-calls").value);
    const errors = [...(model.ok ? [] : model.errors), ...(calls.ok ? [] : [calls.error])];
    $("model-errors").replaceChildren(...errors.map((error) => el("li", error)));
    sayConnection("");
    return { ok: errors.length === 0, choice: model.choice, callLimit: calls.limit };
  }

  $("model-provider").append(...Object.entries(SERVICES).map(([value, { label }]) => el("option", label, { value })));
  $("model-provider").addEventListener("change", () => {
    $("model-model").value = $("model-baseUrl").value = $("model-apiKey").value = "";
    $("model-apiKey").placeholder = "";
    sayConnection("");
    showModelFields();
  });

  $("model-form").addEventListener(
    "submit",
    guard(async (event) => {
      event.preventDefault();
      await askAccess();
      const result = await readModelForm();
      if (!result.ok) return;
      await saveModelChoice(storage, result.choice);
      await saveCallLimit(storage, result.callLimit);
      await loadModel();
      backToList();
    }),
  );

  $("model-test").addEventListener(
    "click",
    guard(async () => {
      await askAccess();
      const result = await readModelForm();
      if (!result.ok) return;
      const button = $("model-test");
      button.disabled = true;
      button.replaceChildren("Testing", dots());
      sayConnection("Testing connection");
      $("model-status").append(dots());
      try {
        await server.testConnection(result.choice ? { model: result.choice } : {});
        sayConnection("\u2713 Connected. The model is ready.", "good outcome");
      } catch (error) {
        sayConnection(`\u2715 ${error.message}`, "low outcome");
      } finally {
        button.disabled = false;
        button.textContent = "Test connection";
      }
    }),
  );

  return { loadModel };
}
