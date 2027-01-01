// The only file in the extension that talks to the network (a static test
// enforces this). It calls the Parakh server on this computer, which runs the
// agent. server/README.md describes the API.

export const SERVER_URL = "http://127.0.0.1:8000";
const TIMEOUT_MS = 10_000; // the server answers at once, the slow work is queued
const DRAFT_TIMEOUT_MS = 25_000; // one model call. Chrome stops the worker at 30 seconds
const CHECK_TIMEOUT_MS = 120_000; // asked by the settings page, where a local model can be slow to load

const NOT_RUNNING = "The Parakh server is not running. Start it, then review again. server/README.md says how.";

const STATUS_MESSAGES = {
  404: "The server no longer has this review. It may have restarted. Review the job again.",
  429: "The server has too many reviews waiting. Try again in a minute.",
};

export function createAgentServer({ baseUrl = SERVER_URL, fetchFn = globalThis.fetch.bind(globalThis) } = {}) {
  async function call(path, { method = "GET", body, timeoutMs = TIMEOUT_MS } = {}) {
    let response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new Error(NOT_RUNNING);
    }
    // 502 carries the server's own plain sentence about why there is no draft.
    if (response.status === 502) throw new Error((await response.json()).detail);
    if (!response.ok)
      throw new Error(
        STATUS_MESSAGES[response.status] ??
          `The Parakh server answered with status ${response.status}. Check its window for the reason.`,
      );
    return response.json();
  }

  return {
    suggest: (body) => call("/suggestions", { method: "POST", body, timeoutMs: DRAFT_TIMEOUT_MS }),
    draftDetails: (body) => call("/details", { method: "POST", body, timeoutMs: CHECK_TIMEOUT_MS }),
    findSkills: (body) => call("/skills", { method: "POST", body, timeoutMs: CHECK_TIMEOUT_MS }),
    fillForm: (body) => call("/forms", { method: "POST", body, timeoutMs: CHECK_TIMEOUT_MS }),
    testConnection: (body) => call("/connection", { method: "POST", body, timeoutMs: CHECK_TIMEOUT_MS }),
    ollamaModels: async () => (await call("/ollama/models")).models,
    add: (review) => call("/reviews", { method: "POST", body: review }),
    get: (id) => call(`/reviews/${encodeURIComponent(id)}`),
    cancel: (id) => call(`/reviews/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}
