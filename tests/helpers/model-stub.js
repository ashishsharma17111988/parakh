// Plays the AI service for the browser engine, from the same answers the review
// tests give as the server. What a test reads of a review sent to the server is
// gathered here from what the model was told.
import { PAGE_TEXT } from "../../src/engine/tools/job-page.js";
import { example } from "./review-example.js";

export const MODEL_URL = "https://api.openai.com/v1/chat/completions";

const readPage = {
  role: "assistant",
  content: null,
  tool_calls: [{ id: "page", type: "function", function: { name: "get_job_page", arguments: "{}" } }],
};
const scriptOf = (job) => job.events.filter((event) => event.type === "model").map((event) => event.message);

// A test that marks the server's missing skills as related has the model say so.
function withRelated(message, job) {
  const match = job.events.find((event) => event.type === "tool_result" && event.name === "match_skills");
  const related = new Map(match?.result.data.missing.map((item) => [item.skill.toLowerCase(), item.relatedTo]));
  const calls = message.tool_calls?.map((call) => {
    if (call.function.name !== "match_skills") return call;
    const args = JSON.parse(call.function.arguments);
    args.skills = args.skills.map((one) => ({ ...one, relatedTo: related.get(one.skill.toLowerCase()) }));
    return { ...call, function: { ...call.function, arguments: JSON.stringify(args) } };
  });
  return calls ? { ...message, tool_calls: calls } : message;
}

// The model's reply at this step, or null for a model still thinking.
function replyFor(job, step) {
  if (job.status === "running") return null;
  if (job.status === "step_limit") return readPage;
  const script = scriptOf(job);
  // The browser engine refuses a review that used no tool, so one comes first.
  const steps = script[0]?.tool_calls ? script : [readPage, ...script];
  return withRelated(steps[step] ?? scriptOf(example.response).at(-1), job);
}

function note(entry, messages) {
  for (const message of messages.filter((one) => one.role === "tool")) {
    const data = JSON.parse(message.content).data;
    if (data?.[PAGE_TEXT]) entry.page = { title: data.title, url: data.url, text: data[PAGE_TEXT] };
    if (data && "resumeText" in data) entry.profile = data;
  }
}

const toolCall = (name, args) => ({
  role: "assistant",
  content: null,
  tool_calls: [{ id: name, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});

/** `test` holds the current test's `sent` list and `answer`, counts cancelled
 * reviews, and takes a request for a resume line. */
export async function stubModel(context, test) {
  context.on("requestfailed", (request) => request.url() === MODEL_URL && test.cancelled());
  await context.route(MODEL_URL, async (route) => {
    const { messages, tools } = route.request().postDataJSON();
    // Settings finds skills and drafts details once a resume is saved. Not what
    // the review tests are about, so the model just says it is done.
    const offered = tools.map((tool) => tool.function.name);
    if (offered.includes("resume_line")) {
      const { line, employer } = test.suggest(JSON.parse(messages.at(-1).content));
      const message = toolCall("resume_line", { line, employer });
      return route.fulfill({ json: { choices: [{ message }] } });
    }
    if (offered.includes("save_skills") || offered.includes("save_detail"))
      return route.fulfill({ json: { choices: [{ message: { role: "assistant", content: "Done." } }] } });
    const step = messages.filter((message) => message.role === "assistant").length;
    if (step === 0) test.sent().push({ page: {}, profile: {}, maxCalls: 0 });
    const entry = test.sent().at(-1);
    entry.maxCalls += 1;
    note(entry, messages);
    const message = replyFor(test.answer(), step);
    if (message) await route.fulfill({ json: { choices: [{ message }] } }).catch(() => {});
  });
}
