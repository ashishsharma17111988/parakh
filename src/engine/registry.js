// The tool registry. run() never throws: every failure comes back as
// {ok: false, error} so the model can read it and recover.

import { fail } from "../tools/result.js";
import { problemsWith } from "./check-arguments.js";
import { clip } from "./tools/text.js";

// Every tool takes this first, so the model says why before it acts (ADR 0023).
export const REASON = {
  type: "string",
  description: "Fill this first. One short sentence for the user on why you are calling this tool now.",
};

export const withReason = (parameters) => ({
  ...parameters,
  properties: { reason: REASON, ...parameters.properties },
  required: ["reason", ...(parameters.required ?? [])],
});

function parse(raw) {
  if (raw === undefined || raw === null || raw === "") return {};
  try {
    const value = JSON.parse(raw);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function createRegistry(tools) {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  return {
    descriptors: () =>
      tools.map(({ name, description, parameters }) => ({
        type: "function",
        function: { name, description, parameters: withReason(parameters) },
      })),
    run(name, rawArguments) {
      const tool = byName.get(name);
      if (!tool)
        return fail(
          `Unknown tool "${clip(String(name ?? "None"), 60)}". Available tools: ${[...byName.keys()].join(", ")}.`,
        );
      const args = parse(rawArguments);
      if (args === null)
        return fail('Arguments must be a JSON object, for example {"name": "value"}. Send valid JSON.');
      // The reason is for the person. A call without one still runs, because asking again costs a model call.
      delete args.reason;
      const problems = problemsWith(args, tool.parameters)
        .slice(0, 5)
        .map(({ path, message }) => `${path}: ${clip(message, 200)}`);
      if (problems.length) return fail(`Invalid arguments for ${name}: ${problems.join("; ")}.`);
      try {
        return tool.run(args);
      } catch (error) {
        // The kind only: a message may quote what was being read.
        console.error(`Tool ${name} failed: ${error.name}`);
        return fail(`Tool ${name} failed unexpectedly. Try again or take a different approach.`);
      }
    },
  };
}
