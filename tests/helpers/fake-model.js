// Stands in for the AI service: a small web server that speaks the OpenAI chat
// API and gives scripted replies. Parakh's own server runs for real and calls
// it, so a test covers everything except the model's judgement.
import { createServer } from "node:http";
import { example } from "./review-example.js";

const call = (name, args = {}) => ({
  id: `call_${name}_${Math.random().toString(36).slice(2)}`,
  type: "function",
  function: { name, arguments: JSON.stringify(args) },
});
const asks = (...calls) => ({ role: "assistant", content: null, tool_calls: calls });
const says = (content) => ({ role: "assistant", content });

const toolResult = (messages, key) =>
  messages
    .filter((message) => message.role === "tool")
    .map((message) => JSON.parse(message.content).data)
    .findLast((data) => data?.[key])[key];

// Which job the model is on shows in the tools it is offered. Each script gives
// the reply for one step. Rust and the invented figure are there to be refused.
const SCRIPTS = {
  ping: () => asks(call("ping")),
  resume_line: () => asks(call("resume_line", { line: "Ran a payment service on Kubernetes.", employer: "Globex" })),
  match_skills: (step) => example.response.events.filter((event) => event.type === "model")[step].message,
  save_skills: (step) =>
    step === 0
      ? asks(call("get_my_profile"))
      : asks(call("save_skills", { skills: ["Node.js", "PostgreSQL", "Docker", "Rust"] })),
  save_detail: (step) =>
    [
      asks(call("get_my_profile")),
      asks(
        call("save_detail", { field: "fullName", value: "Asha Rao" }),
        call("save_detail", { field: "email", value: "asha@example.com" }),
        call("save_detail", { field: "city", value: "Atlantis" }),
        call("save_answer", {
          question: "Tell us about yourself",
          answer: "I am a backend engineer who builds services in Node.js.",
        }),
      ),
      says("Saved."),
    ][step],
  fill_application_form: (step, messages) => {
    if (step === 0) return asks(call("get_form_questions"), call("get_my_profile"), call("get_saved_answers"));
    const answers = toolResult(messages, "untrustedQuestions").map(({ id, type }) => ({
      id,
      value: type === "textarea" ? "I build services in Node.js daily." : "B.Tech",
    }));
    return asks(call("fill_application_form", { answers }));
  },
};

export async function startFakeModel() {
  const calls = []; // every request body, to check what the model was told
  let failure = null;

  function answer(body) {
    calls.push(body);
    const offered = body.tools.map((tool) => tool.function.name);
    const script = SCRIPTS[Object.keys(SCRIPTS).find((name) => offered.includes(name))];
    const step = body.messages.filter((message) => message.role === "assistant").length;
    return script(step, body.messages);
  }

  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const send = (status, json) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(json));
    };
    if (failure) return send(failure, { error: "made up" });
    try {
      send(200, { choices: [{ message: answer(JSON.parse(text)) }] });
    } catch (error) {
      send(500, { error: `The script has no reply: ${error.message}` });
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    calls,
    failWith: (status) => (failure = status), // null makes it work again
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
