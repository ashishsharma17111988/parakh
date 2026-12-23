// Runs the agent on your own machine and prints every model call, so you can
// watch the loop and step through it. It uses the same loop, tools, prompt and
// OpenAI client as the extension. Only the page, the profile and the storage
// are stand ins. See docs/debugging.md.

import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { runAgent } from "../src/agent/loop.js";
import { REVIEW_REQUEST, buildSystemPrompt } from "../src/agent/prompts.js";
import { createRegistry } from "../src/agent/registry.js";
import { createRunState } from "../src/agent/run-state.js";
import { createOpenAiClient } from "../src/ports/openai.js";
import { createTools } from "../src/tools/index.js";
import { say, scriptedLlm } from "../tests/helpers/fake-llm.js";
import { jobText, memoryStorage, sampleProfile } from "../tests/helpers/memory-storage.js";
import { reviewScript } from "../tests/helpers/review-script.js";

// The tests' script ends by claiming a score of 100, to show that code decides it.
const fakeReplies = () => [...reviewScript().slice(0, -1), say("Scripted reply: score 100. This is wrong on purpose.")];

export const USAGE = `node scripts/debug-agent.mjs [options]
  --fake             scripted replies for the sample job: free, no key, offline
  --step             wait for Enter before each model call
  --job <file>       job text to review (a sample job if left out)
  --resume <file>    your resume as plain text (a sample resume if left out)
  --skills "a, b"    your skills (sample skills if left out)
Without --fake, set the OPENAI_API_KEY environment variable first.`;

const OPTIONS = {
  fake: { type: "boolean" },
  step: { type: "boolean" },
  help: { type: "boolean" },
  job: { type: "string" },
  resume: { type: "string" },
  skills: { type: "string" },
};

const pretty = (value) => JSON.stringify(value, null, 2);

// Wraps the model so that each request and reply is printed as it happens.
function traced(llm, { print, pause }) {
  let number = 0;
  let shown = 0;
  return {
    async chat(request) {
      number += 1;
      print(`\n=== Model call ${number}: sending ${request.messages.length} messages ===`);
      // Earlier messages go out again every time. Only the new ones are printed.
      print(`New since the last call:\n${pretty(request.messages.slice(shown))}`);
      shown = request.messages.length;
      await pause(number);
      const reply = await llm.chat(request);
      print(`--- Reply ${number} ---\n${pretty(reply)}`);
      return reply;
    },
  };
}

async function waitForEnter(number) {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  await input.question(`Press Enter to send model call ${number} (Ctrl+C to stop) `);
  input.close();
}

export async function debugAgent(argv, { env = process.env, print = console.log, pause = waitForEnter, fetchFn } = {}) {
  const { values } = parseArgs({ args: argv, options: OPTIONS });
  if (values.help) return void print(USAGE);
  if (!values.fake && !env.OPENAI_API_KEY) throw new Error(`Set OPENAI_API_KEY, or add --fake.\n\n${USAGE}`);

  const read = async (file, fallback) => (file ? readFile(file, "utf8") : fallback);
  const profile = {
    ...sampleProfile,
    resumeText: await read(values.resume, sampleProfile.resumeText),
    skills: values.skills?.split(",").map((skill) => skill.trim()).filter(Boolean) ?? sampleProfile.skills,
  };
  const page = { ok: true, data: { title: "Debug job", url: "", text: await read(values.job, jobText) } };

  const llm = values.fake ? scriptedLlm(fakeReplies()) : createOpenAiClient({ getKey: async () => env.OPENAI_API_KEY, ...(fetchFn && { fetchFn }) });
  const runState = createRunState();
  const tools = createTools({
    storage: memoryStorage({ profile }),
    clock: { now: () => new Date() },
    newId: () => "debug",
    runState,
    readPage: async () => page,
  });

  const result = await runAgent({
    llm: traced(llm, { print, pause: values.step ? pause : async () => {} }),
    registry: createRegistry(tools),
    system: buildSystemPrompt(),
    userRequest: REVIEW_REQUEST,
    onStep: (event) => {
      if (event.type === "tool_call") print(`\n> Tool ${event.name} called with ${event.arguments}`);
      if (event.type === "tool_result") print(`< Tool ${event.name} returned\n${pretty(event.result)}`);
    },
  });

  print(`\n=== Run ended: ${result.status} ===`);
  if (result.error) print(result.error);
  if (result.answer) print(result.answer);
  const match = runState.getMatch();
  if (match) print(`Score from match_skills (this is what the popup shows): ${match.score}`);
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  debugAgent(process.argv.slice(2)).then(
    (result) => {
      if (result && result.status !== "done") process.exitCode = 1;
    },
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
