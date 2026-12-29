// What both model clients need around a call: the error the person reads, the
// time limit and the streamed reply. `http` is passed in, so
// nothing here reaches the network by itself.

export class LlmError extends Error {}

/** The service's own sentence for this status, or a general one. */
export function statusError(service, status, messages) {
  const general =
    status >= 500
      ? `${service} had a problem on its side. Try again in a minute.`
      : `${service} answered with status ${status}.`;
  return new LlmError(messages[status] ?? general);
}

const RETRY_DEFAULT_SECONDS = 2;
const RETRY_CAP_SECONDS = 10;

export function retryDelaySeconds(response) {
  const seconds = Number.parseFloat(response.headers.get("retry-after") ?? "");
  return seconds > 0 ? Math.min(seconds, RETRY_CAP_SECONDS) : RETRY_DEFAULT_SECONDS;
}

export const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

// The data of each server sent event, as it arrives.
async function* events(body, heard) {
  const decoder = new TextDecoder();
  let held = "";
  for await (const chunk of body) {
    heard();
    held += decoder.decode(chunk, { stream: true });
    const lines = held.split("\n");
    held = lines.pop();
    for (const line of lines) if (line.startsWith("data:")) yield line.slice(5).trim();
  }
  if (held.startsWith("data:")) yield held.slice(5).trim();
}

/** Posts JSON and reads the whole reply. The reply is asked for as a stream,
 * because Chrome stops the background worker when a request gets no answer for
 * 30 seconds. The time limit is on silence, so a long answer is not cut off.
 * A service that ignores the wish to stream is read as plain JSON.
 * The reply is {status, headers} with `text` for an error, `json` for a whole
 * answer, or `streamed` for what `read` made of the events. */
export async function post({ http, url, headers, body, seconds, service, unreachable, read }) {
  const abort = new AbortController();
  let timer;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => abort.abort(), seconds * 1000);
  };
  heard();
  try {
    const response = await http(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    heard();
    const answer = { status: response.status, headers: response.headers };
    if (response.status !== 200) return { ...answer, text: await response.text() };
    if (!response.headers.get("content-type")?.includes("text/event-stream"))
      return { ...answer, json: await response.json().catch(() => null) };
    return { ...answer, streamed: await read(events(response.body, heard)) };
  } catch (error) {
    if (error instanceof LlmError) throw error;
    if (abort.signal.aborted) throw new LlmError(`${service} did not answer within ${seconds} seconds. Try again.`);
    throw new LlmError(unreachable);
  } finally {
    clearTimeout(timer);
  }
}

export function parseEvent(data, service) {
  try {
    return JSON.parse(data);
  } catch {
    throw new LlmError(`${service} sent a reply that could not be read. Try again.`);
  }
}
