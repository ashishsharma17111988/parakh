// The only file in the extension that talks to the network (a static test
// enforces this). It calls the Parakh server on this computer, which runs the
// agent. server/README.md describes the API.

export const SERVER_URL = "http://127.0.0.1:8000";
const TIMEOUT_MS = 10_000; // the server answers at once, the slow work is queued

const NOT_RUNNING = "The Parakh server is not running. Start it, then review again. server/README.md says how.";

const STATUS_MESSAGES = {
  404: "The server no longer has this review. It may have restarted. Review the job again.",
  429: "The server has too many reviews waiting. Try again in a minute.",
};

export function createAgentServer({ baseUrl = SERVER_URL, fetchFn = globalThis.fetch.bind(globalThis) } = {}) {
  async function call(path, { method = "GET", body } = {}) {
    let response;
    try {
      response = await fetchFn(`${baseUrl}${path}`, {
        method,
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new Error(NOT_RUNNING);
    }
    if (!response.ok) throw new Error(STATUS_MESSAGES[response.status] ?? `The Parakh server answered with status ${response.status}. Check its window for the reason.`);
    return response.json();
  }

  return {
    add: (review) => call("/reviews", { method: "POST", body: review }),
    get: (id) => call(`/reviews/${encodeURIComponent(id)}`),
    cancel: (id) => call(`/reviews/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}
