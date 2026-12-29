// The agent loop. The model and the tools are passed in.
//
// Every call to the model carries the whole conversation so far: the system
// message, the request, each model reply, each tool call and each tool result.

import { fail } from "../tools/result.js";

export const MAX_TOOL_CALLS_PER_STEP = 8;

export async function runAgent({
  llm,
  registry,
  system,
  userRequest,
  maxSteps,
  onStep = () => {},
  finished = () => false,
  timer = () => performance.now(),
}) {
  const messages = [
    { role: "system", content: system },
    { role: "user", content: userRequest },
  ];
  const tools = registry.descriptors();
  const since = (started) => Math.round(timer() - started); // milliseconds, for the trace

  function runCall(step, call, index) {
    const id = call.id || `call_${step}_${index}`;
    const { name = null, arguments: args = null } = call.function ?? {};
    onStep({ type: "tool_call", step, id, name, arguments: args });
    const started = timer();
    const result =
      index >= MAX_TOOL_CALLS_PER_STEP
        ? fail(`Too many tool calls at once. Ask for at most ${MAX_TOOL_CALLS_PER_STEP} per step.`)
        : registry.run(name, args);
    messages.push({ role: "tool", tool_call_id: id, content: JSON.stringify(result) });
    onStep({ type: "tool_result", step, id, name, result, ms: since(started) });
  }

  for (let step = 1; step <= maxSteps; step++) {
    const sent = messages.length;
    const started = timer();
    let reply;
    try {
      reply = await llm.chat([...messages], tools);
    } catch (error) {
      onStep({ type: "error", step, error: error.message });
      return { status: "error", error: error.message, messages };
    }
    messages.push(reply);
    onStep({ type: "model", step, sent, message: reply, ms: since(started) });

    const calls = reply.tool_calls ?? [];
    if (!calls.length) {
      const answer = reply.content ?? "";
      onStep({ type: "final", step, answer });
      return { status: "done", answer, messages };
    }
    calls.forEach((call, index) => runCall(step, call, index));
    // A tool has all that was wanted, so no further call is made for a closing remark.
    if (finished()) return { status: "done", answer: "", messages };
  }

  onStep({ type: "step_limit", maxSteps });
  return { status: "step_limit", messages };
}
