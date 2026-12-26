// The model picked in settings, kept encrypted because it can hold a key.
// Nothing saved means the server's .env file decides.

export const MODEL_KEY = "modelChoice";

export const SERVICES = Object.freeze({
  "": { label: "Choose a service", fields: [], goesTo: "", steps: [] },
  openai: {
    label: "OpenAI",
    fields: ["apiKey", "model"],
    goesTo: "Your resume and the job text go to OpenAI.",
    steps: [
      "Sign in at platform.openai.com and add billing. A ChatGPT subscription does not include this.",
      "Create a key under API keys.",
      "Paste it below, press Test connection, then Save model.",
    ],
  },
  claude: {
    label: "Claude",
    fields: ["apiKey", "model"],
    goesTo: "Your resume and the job text go to Anthropic.",
    steps: [
      "Sign in at platform.claude.com and add credit. A Claude.ai subscription does not include this.",
      "Create a key under API keys.",
      "Paste it below, press Test connection, then Save model.",
    ],
  },
  grok: {
    label: "Grok",
    fields: ["apiKey", "model"],
    goesTo: "Your resume and the job text go to Grok (api.grok.com).",
    steps: [
      "Sign in at console.x.ai and add credit.",
      "Create a key under API keys.",
      "Paste it below, press Test connection, then Save model.",
    ],
  },
  gemini: {
    label: "Gemini",
    fields: ["apiKey", "model"],
    goesTo: "Your resume and the job text go to Google.",
    steps: [
      "Sign in at aistudio.google.com.",
      "Create a key under API keys.",
      "Paste it below, press Test connection, then Save model.",
    ],
  },
  openrouter: {
    label: "OpenRouter (many models, one key)",
    fields: ["apiKey", "model"],
    goesTo: "Your resume and the job text go to OpenRouter, which passes them to the company that runs the model.",
    steps: [
      "Sign in at openrouter.ai and add credit.",
      "Create a key under Keys.",
      "Pick a model that supports tools at openrouter.ai/models and copy its name.",
      "Enter both below, press Test connection, then Save model.",
    ],
  },
  ollama: {
    label: "Ollama (on this computer)",
    fields: ["model"],
    goesTo: "No key needed. Your resume stays on this computer.",
    steps: [
      "Install Ollama from ollama.com and keep it running.",
      "Download a model that supports tools, for example: ollama pull llama3.2",
      "Enter its name below, press Test connection, then Save model. The Parakh server on this computer talks to Ollama at localhost:11434.",
    ],
  },
  compatible: {
    label: "Any other service",
    fields: ["baseUrl", "model", "apiKey"],
    goesTo: "Your resume and the job text go to this address.",
    steps: [
      "Works with any service that offers an OpenAI-compatible API, such as DeepSeek, Mistral, Groq or LM Studio. Its API guide gives the address.",
      "Enter the address, the model name and the key if it needs one. The model must support tools.",
      "Press Test connection, then Save model.",
    ],
  },
});

const THIS_COMPUTER = new Set(["localhost", "127.0.0.1", "[::1]"]);

function addressError(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    return "The service address should look like https://the-service.example/v1";
  }
  if (url.protocol === "https:" || (url.protocol === "http:" && THIS_COMPUTER.has(url.hostname))) return null;
  return "The service address must start with https:// unless it is on this computer.";
}

// A saved key is kept only while it would go to the same place as before.
export function formToChoice(form, saved) {
  const service = SERVICES[form.provider];
  if (!form.provider || !service) return { ok: true, choice: null };
  const value = (name) => (service.fields.includes(name) ? (form[name] ?? "").trim() : "");
  const choice = { provider: form.provider, model: value("model"), baseUrl: value("baseUrl"), apiKey: value("apiKey") };
  const samePlace = saved?.provider === choice.provider && saved.baseUrl === choice.baseUrl;
  if (!choice.apiKey && samePlace && service.fields.includes("apiKey")) choice.apiKey = saved.apiKey;

  const errors = [];
  if (["openrouter", "ollama", "compatible"].includes(form.provider) && !choice.model)
    errors.push("Enter the model name.");
  if (form.provider === "compatible") {
    const problem = addressError(choice.baseUrl);
    if (problem) errors.push(problem);
  }
  return errors.length ? { ok: false, errors } : { ok: true, choice };
}

export const readModelChoice = async (storage) => (await storage.get(MODEL_KEY)) ?? null;

export const saveModelChoice = (storage, choice) =>
  choice ? storage.set(MODEL_KEY, choice) : storage.remove(MODEL_KEY);

// The extra field a request to the server carries, if any.
export async function modelField(storage) {
  const model = await readModelChoice(storage);
  return model ? { model } : {};
}
