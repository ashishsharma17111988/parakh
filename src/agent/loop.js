// The agent loop. Pure: no browser APIs. The model and the tools are injected.
//
// Every call to the model carries the whole conversation so far: the system
// message, the request, each model reply, each tool call and each tool result.

export const DEFAULT_MAX_STEPS = 8;
export const MAX_TOOL_CALLS_PER_STEP = 8;

const errorText = (error) => (error instanceof Error ? error.message : String(error));

export async function runAgent({
  llm,
  registry,
  system,
  userRequest,
  onStep = () => {},
  maxSteps = DEFAULT_MAX_STEPS,
  signal,
}) {
  // A broken listener must not break the run.
  const emit = (event) => {
    try {
      onStep(event);
    } catch {
      // ignored on purpose
    }
  };

  const messages = [
    { role: "system", content: system },
    { role: "user", content: userRequest },
  ];
  const tools = registry.descriptors();
  const cancelled = () => ({ status: "cancelled", messages });

  for (let step = 1; step <= maxSteps; step++) {
    if (signal?.aborted) return cancelled();
    const sent = messages.length;
    let reply;
    try {
      reply = await llm.chat({ messages: messages.slice(), tools, signal });
    } catch (error) {
      if (signal?.aborted) return cancelled();
      const message = errorText(error);
      emit({ type: "error", step, error: message });
      return { status: "error", error: message, messages };
    }

    messages.push(reply);
    emit({ type: "model", step, sent, message: reply });

    const calls = reply.tool_calls ?? [];
    if (calls.length === 0) {
      const answer = reply.content ?? "";
      emit({ type: "final", step, answer });
      return { status: "done", answer, messages };
    }

    for (const [index, call] of calls.entries()) {
      if (signal?.aborted) return cancelled();
      const id = call?.id ?? `call_${step}_${index}`;
      const name = call?.function?.name;
      const args = call?.function?.arguments;
      emit({ type: "tool_call", step, id, name, arguments: args });

      const result =
        index >= MAX_TOOL_CALLS_PER_STEP
          ? { ok: false, error: `Too many tool calls at once. Ask for at most ${MAX_TOOL_CALLS_PER_STEP} per step.` }
          : await registry.run(name, args);

      messages.push({ role: "tool", tool_call_id: id, content: JSON.stringify(result) });
      emit({ type: "tool_result", step, id, name, result });
    }
  }

  emit({ type: "step_limit", maxSteps });
  return { status: "step_limit", messages };
}
