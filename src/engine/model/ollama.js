// The models already in Ollama, so the person can pick one instead of typing its name.

import { LlmError } from "./request.js";
import { OLLAMA_URL } from "./providers.js";

export const NOT_FOUND = "Ollama was not found on this computer. Open it, then press Test connection.";
const TIMEOUT_MS = 5000;

export async function installedModels(http) {
  let models;
  try {
    const response = await http(new URL("/api/tags", OLLAMA_URL).href, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    ({ models } = await response.json());
  } catch {
    throw new LlmError(NOT_FOUND);
  }
  // An older Ollama does not say what a model can do.
  return (models ?? [])
    .filter(({ capabilities }) => !capabilities || capabilities.includes("tools"))
    .map(({ name }) => name);
}
