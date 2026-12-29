// Anthropic. The rest of the engine speaks the OpenAI message shape, so this
// turns it into Claude's and back. The key is sent only in its header and never
// put into an error message.

import { LlmError, parseEvent, post, retryDelaySeconds, sleep, statusError } from "./request.js";

export const CLAUDE_MODEL = "claude-opus-5-6";
export const CLAUDE_URL = "https://api.anthropic.com/v1/messages";
const EFFORT = "low";
export const MAX_TOKENS = 16000;
const TIMEOUT_SECONDS = 60;
// If the model declines a request, the API retries it on another Claude model.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
// Claude's own reply blocks ride along on our message, because they must go back
// to the API exactly as they came.
export const BLOCKS = "claude_content";
const RETRIED = [408, 409, 429];

const STATUS_MESSAGES = {
  400: "Anthropic could not accept the request. Try again, or review a shorter job text.",
  401: "Anthropic rejected the key. Check it in Parakh settings.",
  403: "This key is not allowed to use the model Parakh needs. Check the key's limits in the Claude Console.",
  404: "Anthropic does not offer the model Parakh uses to this key.",
  429: "Anthropic says the key is out of quota or sending too fast. Check your billing and try again in a minute.",
};

function addResult(turns, message) {
  const result = { type: "tool_result", tool_use_id: message.tool_call_id, content: message.content };
  if (JSON.parse(message.content).ok === false) result.is_error = true;
  const last = turns.at(-1);
  if (last?.role === "user" && Array.isArray(last.content)) last.content.push(result);
  else turns.push({ role: "user", content: [result] });
}

/** Returns {system, turns}. Results of one turn's tool calls must share one user message. */
export function toClaude(messages) {
  let system = "";
  const turns = [];
  for (const message of messages) {
    if (message.role === "system") system = message.content;
    else if (message.role === "tool") addResult(turns, message);
    else turns.push({ role: message.role, content: message[BLOCKS] ?? message.content });
  }
  return { system, turns };
}

export const toClaudeTools = (tools) =>
  tools.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: f.parameters }));

export function fromClaude(blocks) {
  const text = blocks
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("");
  const calls = blocks
    .filter((block) => block.type === "tool_use")
    .map(({ id, name, input }) => ({ id, type: "function", function: { name, arguments: JSON.stringify(input) } }));
  const message = { role: "assistant", content: text || null, [BLOCKS]: blocks };
  if (calls.length) message.tool_calls = calls;
  return message;
}

const DELTAS = {
  text_delta: (block, delta) => (block.text += delta.text),
  thinking_delta: (block, delta) => (block.thinking += delta.thinking),
  signature_delta: (block, delta) => (block.signature = delta.signature),
  citations_delta: (block, delta) => (block.citations = [...(block.citations ?? []), delta.citation]),
  input_json_delta: (block, delta) => (block.written = (block.written ?? "") + delta.partial_json),
};

function finishBlock(block) {
  const { written, ...rest } = block;
  return written ? { ...rest, input: parseEvent(written, "Anthropic") } : rest;
}

// Puts the streamed events back together into the reply a whole answer would be.
async function readReply(events) {
  const content = [];
  let stopReason = null;
  for await (const data of events) {
    const event = parseEvent(data, "Anthropic");
    if (event.type === "error") throw new LlmError("Anthropic had a problem on its side. Try again in a minute.");
    if (event.type === "content_block_start") content[event.index] = { ...event.content_block };
    if (event.type === "content_block_delta") DELTAS[event.delta.type]?.(content[event.index], event.delta);
    if (event.type === "message_delta") stopReason = event.delta.stop_reason;
  }
  return { content: content.filter(Boolean).map(finishBlock), stop_reason: stopReason };
}

export function createClaudeClient({ apiKey, model }, { http, wait = sleep }) {
  const chosen = model || CLAUDE_MODEL;
  const send = (body) =>
    post({
      http,
      url: CLAUDE_URL,
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": FALLBACK_BETA,
        // Anthropic asks for this from a browser. The key stays with the person who owns it.
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body,
      seconds: TIMEOUT_SECONDS,
      service: "Anthropic",
      unreachable: "Could not reach Anthropic. Check your connection.",
      read: readReply,
    });

  return {
    model: chosen,
    async chat(messages, tools) {
      if (!apiKey) throw new LlmError("No Anthropic key is set. Add it in Parakh settings.");
      const { system, turns } = toClaude(messages);
      const body = {
        model: chosen,
        max_tokens: MAX_TOKENS,
        system,
        messages: turns,
        tools: toClaudeTools(tools),
        output_config: { effort: EFFORT },
        // Each call repeats the tools, the instructions and the history, so let
        // Claude cache them and read them back at a lower price.
        cache_control: { type: "ephemeral" },
        fallbacks: "default",
        stream: true,
      };
      let answer = await send(body);
      if (RETRIED.includes(answer.status) || answer.status >= 500) {
        await wait(retryDelaySeconds(answer));
        answer = await send(body);
      }
      if (answer.status !== 200) throw statusError("Anthropic", answer.status, STATUS_MESSAGES);
      const reply = answer.streamed ?? answer.json;
      if (!reply?.content) throw new LlmError("Anthropic sent a reply without a message. Try again.");
      // A cut off or declined reply may hold half a tool call, so none of it is used.
      if (!["end_turn", "tool_use", "stop_sequence"].includes(reply.stop_reason))
        throw new LlmError(`Claude stopped before finishing (${reply.stop_reason}). Try again.`);
      return fromClaude(reply.content);
    },
  };
}
