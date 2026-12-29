// One review: build the tools for this page and profile, then run the loop.

import { runAgent } from "./agent.js";
import { REVIEW_REQUEST, SYSTEM_PROMPT } from "./prompts.js";
import { createRegistry } from "./registry.js";
import { createTools, newRunState } from "./tools/index.js";
import { engineProfile } from "./tools/profile.js";

export const NO_TOOLS_ERROR =
  "The model answered without using Parakh's tools, so there is no score. Use a model that supports tool calling.";

export async function runReview({ page, profile, llm, maxCalls, onStep = () => {}, now = () => new Date(), timer }) {
  const state = newRunState();
  const registry = createRegistry(createTools({ page, profile: engineProfile(profile), now, state }));
  let result = await runAgent({
    llm,
    registry,
    system: SYSTEM_PROMPT,
    userRequest: REVIEW_REQUEST,
    maxSteps: maxCalls,
    onStep,
    timer,
  });
  // Common with small local models: they reply in text and never call a tool.
  if (result.status === "done" && !result.messages.some((message) => message.role === "tool")) {
    onStep({ type: "error", step: 1, error: NO_TOOLS_ERROR });
    result = { ...result, status: "error", error: NO_TOOLS_ERROR };
  }
  return { ...result, match: state.match };
}
