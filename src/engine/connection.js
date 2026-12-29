// Checks a model before the person relies on it: can it be reached, and does it
// call a tool when asked? Reviews need both. No personal data is sent.

import { objectSchema } from "./tools/schema.js";

export const PING = {
  type: "function",
  function: { name: "ping", description: "Check the connection.", parameters: objectSchema({}) },
};
export const PING_MESSAGES = [
  { role: "system", content: "This is a connection check. Call the ping tool." },
  { role: "user", content: "Call ping now." },
];
export const NO_PING_ERROR =
  "The model answered but did not call the test tool, so it cannot run reviews. Pick a model that supports tool calling.";

export async function checkModel(llm) {
  const reply = await llm.chat([...PING_MESSAGES], [PING]);
  if (!reply.tool_calls?.length) throw new Error(NO_PING_ERROR);
}
