// The only file that talks to the network (a static test enforces this).
// It sends the chat history and tool definitions to OpenAI and returns the
// assistant message. The key is read per call, sent only in the Authorization
// header, and never put into an error message.

const OPENAI_BASE = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-6-luna";
// This model accepts function tools on chat completions only with reasoning off.
const REASONING_EFFORT = "none";
// Chrome stops a service worker whose request takes more than 30 seconds to answer.
const DEFAULT_TIMEOUT_MS = 25_000;
const RETRY_AFTER_CAP_MS = 10_000;
const RETRY_AFTER_DEFAULT_MS = 2_000;

export class LlmError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "LlmError";
    this.code = code;
  }
}

const STATUS_MESSAGES = {
  400: "OpenAI could not accept the request. Try again, or review a shorter job text.",
  401: "OpenAI rejected the key. Check it in Parakh settings.",
  403: "This key is not allowed to use the model Parakh needs. Check the key's limits at platform.openai.com.",
  404: "OpenAI does not offer the model Parakh uses to this key. Check for a newer version of Parakh.",
  429: "OpenAI says the key is out of quota or sending too fast. Check your OpenAI billing and try again in a minute.",
};

function statusError(status) {
  const fallback = status >= 500 ? "OpenAI had a problem on its side. Try again in a minute." : `OpenAI answered with status ${status}.`;
  return new LlmError(`http_${status}`, STATUS_MESSAGES[status] ?? fallback);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(response) {
  const seconds = Number(response.headers.get("retry-after"));
  if (!Number.isFinite(seconds) || seconds <= 0) return RETRY_AFTER_DEFAULT_MS;
  return Math.min(seconds * 1000, RETRY_AFTER_CAP_MS);
}

export function createOpenAiClient({
  getKey,
  model = DEFAULT_MODEL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  baseUrl = OPENAI_BASE, // tests point this at a local fake server; the worker never sets it
  fetchFn = globalThis.fetch.bind(globalThis),
  sleep = wait,
}) {
  async function attempt(key, body, cancel) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body,
        signal: cancel ? AbortSignal.any([controller.signal, cancel]) : controller.signal,
      });
      if (!response.ok) return { response };
      return { response, json: await response.json() };
    } catch (error) {
      if (cancel?.aborted) throw new LlmError("cancelled", "The review was cancelled.");
      if (controller.signal.aborted) {
        throw new LlmError("timeout", `OpenAI did not answer within ${Math.round(timeoutMs / 1000)} seconds. Try again.`);
      }
      if (error instanceof SyntaxError) throw new LlmError("bad_response", "OpenAI sent a reply Parakh could not read. Try again.");
      throw new LlmError("network", "Could not reach OpenAI. Check your connection and that Parakh has permission to use api.openai.com.");
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async chat({ messages, tools, signal }) {
      const key = await getKey();
      if (!key) throw new LlmError("no_key", "No OpenAI key is saved. Add one in Parakh settings.");
      const body = JSON.stringify({ model, reasoning_effort: REASONING_EFFORT, messages, tools });

      let result = await attempt(key, body, signal);
      if (result.response.status === 429) {
        await sleep(retryDelay(result.response));
        result = await attempt(key, body, signal);
      }
      if (!result.response.ok) throw statusError(result.response.status);

      const message = result.json?.choices?.[0]?.message;
      if (!message || message.role !== "assistant") {
        throw new LlmError("bad_response", "OpenAI sent a reply without a message. Try again.");
      }
      return message;
    },
  };
}
