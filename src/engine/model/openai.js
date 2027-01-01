// The OpenAI chat API, spoken to OpenAI itself or to any service that copies
// it, such as Grok, Gemini or Ollama. The key is sent only in the Authorization
// header and never put into an error message.

import { LlmError, parseEvent, post, retryDelaySeconds, sleep, statusError } from "./request.js";

export const OPENAI_MODEL = "gpt-6-luna";
export const OPENAI_URL = "https://api.openai.com/v1";
export const TIMEOUT_SECONDS = 60;
// These models may think before they answer.
export const HOSTED_TIMEOUT_SECONDS = 120;
// A model on your own computer can take minutes to answer.
export const COMPATIBLE_TIMEOUT_SECONDS = 300;

const STATUS_MESSAGES = {
  400: "OpenAI could not accept the request. Try again, or review a shorter job text.",
  401: "OpenAI rejected the key. Check it in Parakh settings.",
  403: "This key is not allowed to use the model Parakh needs. Check the key's limits at platform.openai.com.",
  404: "OpenAI does not offer the model Parakh uses to this key.",
  429: "OpenAI says the key is out of quota or sending too fast. Check your OpenAI billing and try again in a minute.",
};

// One delta's part of a tool call, added to what is held. Fields this code does
// not know, such as Gemini's thought signature, are kept to go back as they came.
function addCall(calls, { index, id, type, function: named = {}, ...rest }) {
  const at = index ?? (id && calls.at(-1)?.id !== id ? calls.length : Math.max(0, calls.length - 1));
  calls[at] ??= { id: "", type: "function", function: { name: "", arguments: "" } };
  const call = calls[at];
  Object.assign(call, rest, id && { id }, type && { type });
  if (named.name) call.function.name = named.name;
  call.function.arguments += named.arguments ?? "";
}

const joined = (held, part) => {
  if (typeof held === "string" && typeof part === "string") return held + part;
  return Array.isArray(held) && Array.isArray(part) ? [...held, ...part] : part;
};

async function readReply(events, service) {
  const message = { role: "assistant", content: null };
  const calls = [];
  let answered = false;
  // A stream that stops early must not pass for a whole reply.
  let whole = false;
  for await (const data of events) {
    if (data === "[DONE]") {
      whole = true;
      break;
    }
    const event = parseEvent(data, service);
    if (event.error) throw new LlmError(`${service} had a problem on its side. Try again in a minute.`);
    if (event.choices?.[0]?.finish_reason) whole = true;
    const delta = event.choices?.[0]?.delta;
    if (!delta) continue;
    answered = true;
    for (const [key, part] of Object.entries(delta))
      if (part !== null && key !== "tool_calls" && key !== "role") message[key] = joined(message[key], part);
    for (const part of delta.tool_calls ?? []) addCall(calls, part);
  }
  if (!answered || !whole) return null;
  return calls.length ? { ...message, tool_calls: calls.filter(Boolean) } : message;
}

const replyOf = (answer) => {
  const message = answer.streamed ?? answer.json?.choices?.[0]?.message;
  return message?.role === "assistant" ? message : null;
};

function createChatClient({ service, baseUrl, model, extraBody, seconds, statusMessages, apiKey, needsKey }, io) {
  const { http, wait = sleep } = io;
  const send = (body) =>
    post({
      http,
      url: `${baseUrl}/chat/completions`,
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      body,
      seconds,
      service,
      unreachable: `${service} could not be reached. Check that it is running and your connection.`,
      read: (events) => readReply(events, service),
    });

  return {
    model,
    async chat(messages, tools) {
      if (needsKey && !apiKey) throw new LlmError(needsKey);
      const body = { model, ...extraBody, messages, tools, stream: true };
      let answer = await send(body);
      // Some models the person can choose have no reasoning setting and refuse it.
      const refused = (answer.text ?? "").toLowerCase().replaceAll("_", ""); // Grok has spelled it reasoningEffort
      if (answer.status === 400 && "reasoning_effort" in body && refused.includes("reasoningeffort")) {
        delete body.reasoning_effort;
        answer = await send(body);
      }
      if (answer.status === 429) {
        await wait(retryDelaySeconds(answer));
        answer = await send(body);
      }
      if (answer.status !== 200) throw statusError(service, answer.status, statusMessages);
      const reply = replyOf(answer);
      if (!reply) throw new LlmError(`${service} sent a reply without a message. Try again.`);
      return reply;
    },
  };
}

export function createOpenAiClient({ apiKey, model }, io) {
  // The person's own choice of model, so the messages name it.
  const named = model && {
    400: `OpenAI could not accept the request. Check that the model ${model} supports tool calling, or review a shorter job text.`,
    403: `This key is not allowed to use the model ${model}. Check the key's limits at platform.openai.com.`,
    404: `OpenAI has no model called ${model} for this key. Check Model name in Parakh settings.`,
  };
  return createChatClient(
    {
      service: "OpenAI",
      baseUrl: OPENAI_URL,
      model: model || OPENAI_MODEL,
      // This model accepts function tools on chat completions only with reasoning off.
      extraBody: { reasoning_effort: "none" },
      seconds: TIMEOUT_SECONDS,
      statusMessages: { ...STATUS_MESSAGES, ...named },
      apiKey,
      needsKey: "No OpenAI key is set. Add it in Parakh settings.",
    },
    io,
  );
}

/** A named service on the internet with the same API. providers.js lists them. */
export function createHostedClient({ apiKey, service, baseUrl, model, extraBody }, io) {
  return createChatClient(
    {
      service,
      baseUrl,
      model,
      extraBody,
      seconds: HOSTED_TIMEOUT_SECONDS,
      statusMessages: {
        // Some services answer 400, not 401, to a wrong key.
        400: `${service} could not accept the request. Check the key, and that the model ${model} supports tool calling.`,
        401: `${service} rejected the key. Check it in Parakh settings.`,
        402: `Your ${service} account is out of credit. Add some and try again.`,
        403: `${service} does not allow this key to use the model ${model}. Check the key's limits and your credit.`,
        404: `${service} has no model called ${model} that fits this request. Check Model name in Parakh settings.`,
        429: `${service} says the key is out of quota or sending too fast. Check your billing and try again in a minute.`,
      },
      apiKey,
      needsKey: `No ${service} key is set. Add it in Parakh settings.`,
    },
    io,
  );
}

/** Any other service with the same API. It needs an address and a model, and a
 * key only if the service asks for one. */
export function createCompatibleClient({ apiKey, baseUrl, model, statusMessages }, io) {
  return createChatClient(
    {
      service: "The model service",
      baseUrl: baseUrl.replace(/\/+$/, ""),
      model,
      extraBody: {},
      seconds: COMPATIBLE_TIMEOUT_SECONDS,
      statusMessages: {
        400: "The model service could not accept the request. Check that the model supports tool calling.",
        401: "The model service rejected the key. Check it in Parakh settings.",
        403: "The model service did not allow this request. Check the key in Parakh settings.",
        404: `The model service has no model called ${model}, or the address is wrong. With Ollama, run: ollama pull ${model}`,
        429: "The model service says requests are too fast or the key is out of quota. Try again in a minute.",
        ...statusMessages,
      },
      apiKey,
      needsKey: "",
    },
    io,
  );
}
