// Picks the model service the person chose in settings. Claude has its own
// client. The rest speak the OpenAI chat API.

import { CLAUDE_URL, createClaudeClient } from "./claude.js";
import { createCompatibleClient, createHostedClient, createOpenAiClient, OPENAI_URL } from "./openai.js";

// Grok and Gemini think at length unless told not to, and thinking is billed.
const LESS_THINKING = { reasoning_effort: "low" };
// Named services, so the person need not type an address. An empty model means they must name one.
export const HOSTED = {
  grok: { service: "Grok", baseUrl: "https://api.grok.com/v1", model: "grok-4.7", extraBody: LESS_THINKING },
  gemini: {
    service: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-3.8-flash",
    extraBody: LESS_THINKING,
  },
  openrouter: { service: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "", extraBody: {} },
};
export const OLLAMA_URL = "http://localhost:11434/v1";
const OLLAMA_REFUSED =
  "Ollama does not let Parakh in yet. Set OLLAMA_ORIGINS as the steps under AI model in Parakh settings say, then restart Ollama.";
const THIS_COMPUTER = ["localhost", "127.0.0.1", "[::1]"];

// Where a choice's requests go, as the permission the browser asks for, or null
// while the choice does not say yet. A match pattern takes no port.
export function serviceOrigin({ provider, baseUrl = "" } = {}) {
  const fixed = { openai: OPENAI_URL, claude: CLAUDE_URL, ollama: OLLAMA_URL, compatible: baseUrl };
  const address = Object.hasOwn(HOSTED, provider) ? HOSTED[provider].baseUrl : fixed[provider];
  if (!URL.canParse(address)) return null;
  const { protocol, hostname } = new URL(address);
  return `${protocol}//${hostname}/*`;
}

function compatible({ provider, baseUrl, model, apiKey }, io) {
  const address = provider === "ollama" ? OLLAMA_URL : baseUrl;
  if (!address || !model) throw new Error("Choose a model, and the service's address, in Parakh settings.");
  const { protocol, hostname } = new URL(address);
  if (protocol !== "https:" && !(protocol === "http:" && THIS_COMPUTER.includes(hostname)))
    throw new Error("The address must start with https:// unless the service is on this computer.");
  const statusMessages = provider === "ollama" ? { 403: OLLAMA_REFUSED } : {};
  return createCompatibleClient({ apiKey, baseUrl: address, model, statusMessages }, io);
}

/** `choice` is what settings holds: {provider, model, apiKey, baseUrl}.
 * `io` is {http, wait}. A key only goes to the service it was entered for. */
export function createModel(choice, io) {
  const { provider = "openai", model = "", apiKey = "" } = choice;
  if (provider === "claude") return createClaudeClient({ apiKey, model }, io);
  if (provider === "openai") return createOpenAiClient({ apiKey, model }, io);
  if (Object.hasOwn(HOSTED, provider)) {
    const hosted = HOSTED[provider];
    const named = model || hosted.model;
    if (!named) throw new Error(`Choose a model for ${hosted.service} in Parakh settings.`);
    return createHostedClient({ ...hosted, apiKey, model: named }, io);
  }
  if (provider === "ollama" || provider === "compatible") return compatible({ ...choice, provider }, io);
  throw new Error("Choose a model service in Parakh settings.");
}
