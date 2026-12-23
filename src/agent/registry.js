// The tool registry. run() never throws: every failure comes back as
// { ok: false, error } so the model can read it and recover.
import { validate } from "./schema.js";

const fail = (error) => ({ ok: false, error });
const clip = (text) => String(text).slice(0, 60);

function parseArguments(raw) {
  if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) return { ok: true, value: raw };
  if (raw === undefined || raw === "") return { ok: true, value: {} };
  try {
    const value = JSON.parse(raw);
    if (value !== null && typeof value === "object" && !Array.isArray(value)) return { ok: true, value };
  } catch {
    // fall through to the shared error below
  }
  return fail("Arguments must be a JSON object, for example {\"name\": \"value\"}. Send valid JSON.");
}

function isResult(result) {
  return result !== null && typeof result === "object" && typeof result.ok === "boolean";
}

export function createRegistry(tools) {
  const byName = new Map();
  for (const tool of tools) {
    const { name } = tool.descriptor;
    if (byName.has(name)) throw new Error(`Duplicate tool name: ${name}`);
    byName.set(name, tool);
  }
  const names = [...byName.keys()];

  return {
    names,

    descriptors() {
      return tools.map(({ descriptor }) => ({
        type: "function",
        function: {
          name: descriptor.name,
          description: descriptor.description,
          parameters: descriptor.parameters,
        },
      }));
    },

    async run(name, rawArguments) {
      const tool = byName.get(name);
      if (!tool) return fail(`Unknown tool "${clip(name)}". Available tools: ${names.join(", ")}.`);

      const parsed = parseArguments(rawArguments);
      if (!parsed.ok) return parsed;

      const problems = validate(parsed.value, tool.descriptor.parameters);
      if (problems.length > 0) return fail(`Invalid arguments for ${name}: ${problems.join("; ")}.`);

      try {
        const result = await tool.run(parsed.value);
        return isResult(result) ? result : fail(`Tool ${name} returned an unexpected result. Try a different approach.`);
      } catch {
        return fail(`Tool ${name} failed unexpectedly. Try again or take a different approach.`);
      }
    },
  };
}
