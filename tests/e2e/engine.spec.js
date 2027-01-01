// What a person does that calls the model, on the engine that needs no server
// (ADR 0028). The AI service is played by a stub, and nothing listens for a server.
import { createServer } from "node:http";
import { test, expect } from "@playwright/test";
import { launchExtension } from "../helpers/launch-extension.js";
import { MODEL_URL } from "../helpers/model-stub.js";

const FORM_URL = "http://careers.test/apply";
const FORM = `<!doctype html><title>Apply at Acme</title><form>
  <label>Full name <input name="name"></label><label>Email <input name="email" type="email"></label>
  <label>Why do you want to work here? <textarea name="why"></textarea></label>
  <button>Submit application</button></form>`;
const WHY = "I have built payment services in Node.js and want to do more of it.";

const calls = (...all) => ({
  role: "assistant",
  content: null,
  tool_calls: all.map(([name, args], number) => ({
    id: `call_${number}`,
    type: "function",
    function: { name, arguments: JSON.stringify(args) },
  })),
});
const done = { role: "assistant", content: "Done." };

// The reply for each job, told apart by the tools on offer.
const replies = {
  ping: () => calls(["ping", {}]),
  save_skills: () => calls(["save_skills", { skills: ["Terraform", "Kafka"] }]),
  save_detail: (step) => (step ? done : calls(["save_detail", { field: "email", value: "asha@example.com" }])),
  fill_application_form: (step, messages) => {
    const [id] = JSON.parse(messages[1].content.slice(messages[1].content.indexOf("[")));
    return step ? done : calls(["fill_application_form", { answers: [{ id, value: WHY }] }]);
  },
};

// Refuses whoever names an extension as the sender, as the real Ollama does.
const ollamaCalls = [];
const ollama = createServer(async (request, response) => {
  if (request.headers.origin?.startsWith("chrome-extension://")) return response.writeHead(403).end();
  response.setHeader("content-type", "application/json");
  if (request.url === "/api/tags")
    return response.end(JSON.stringify({ models: [{ name: "llama3.2:latest" }, { name: "qwen3:8b" }] }));
  let body = "";
  for await (const part of request) body += part;
  ollamaCalls.push(JSON.parse(body).model);
  response.end(JSON.stringify({ choices: [{ message: replies.ping() }] }));
});

let extension;
let context;
let settings;
const asked = [];

test.beforeAll(async () => {
  await new Promise((ready) => ollama.listen(0, "127.0.0.1", ready));
  extension = await launchExtension({
    engine: "browser",
    hostPermissions: ["https://api.openai.com/*", "http://careers.test/*", "http://localhost/*"],
    // The person running the tests may have the real Ollama on its usual port.
    args: [`--host-resolver-rules=MAP localhost:11434 127.0.0.1:${ollama.address().port}`],
  });
  context = extension.context;
  await context.route(MODEL_URL, async (route) => {
    const { messages, tools } = route.request().postDataJSON();
    const offered = tools.map((tool) => tool.function.name);
    const job = Object.keys(replies).find((name) => offered.includes(name));
    asked.push(job);
    const step = messages.filter((message) => message.role === "assistant").length;
    await route.fulfill({ json: { choices: [{ message: replies[job](step, messages) }] } });
  });
  await context.route("http://careers.test/**", (route) => route.fulfill({ contentType: "text/html", body: FORM }));

  settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await expect(settings.getByRole("heading", { name: "Next, your browser asks about all websites" })).toBeVisible();
  await settings.getByRole("button", { name: "Create passphrase" }).click();
});

test.afterAll(async () => {
  await extension?.close();
  ollama.close();
});

test("settings says data goes straight to the chosen service, and never speaks of a server", async () => {
  await settings.goto(`${extension.settingsUrl}#security`);
  await expect(settings.getByRole("heading", { name: "Where your data goes" })).toBeVisible();
  await expect(settings.getByRole("heading", { name: "Review server" })).toHaveCount(0);

  await settings.goto(`${extension.settingsUrl}#model`);
  const service = settings.getByLabel("Service", { exact: true });
  await service.selectOption("claude");
  await expect(settings.getByText(/to Anthropic\. That can be the job page, .* if you agree/)).toBeVisible();
  expect(await settings.locator("body").textContent()).not.toContain("Parakh server");
});

test("Ollama works as installed, with its models in a list", async () => {
  await settings.goto(`${extension.settingsUrl}#model`);
  await settings.getByLabel("Service", { exact: true }).selectOption("ollama");
  await expect(settings.getByText("2 models found in Ollama on this computer.")).toBeVisible();
  await expect(settings.getByLabel("Model name")).toBeHidden();
  await settings.getByLabel("Model", { exact: true }).selectOption("qwen3:8b");
  await settings.getByRole("button", { name: "Test connection" }).click();
  await expect(settings.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
  expect(ollamaCalls).toEqual(["qwen3:8b"]);

  await settings.getByLabel("Service", { exact: true }).selectOption("openai");
  await expect(settings.getByLabel("Model name")).toBeVisible();
  await expect(settings.getByLabel("Model", { exact: true })).toBeHidden();
});

test("Test connection reaches the chosen service", async () => {
  await settings.goto(`${extension.settingsUrl}#model`);
  await settings.getByLabel("Service", { exact: true }).selectOption("openai");
  await settings.getByLabel("API key").fill("sk-test-only");
  await settings.getByRole("button", { name: "Test connection" }).click();
  await expect(settings.getByRole("status").filter({ hasText: "Connected" })).toBeVisible();
  await settings.getByRole("button", { name: "Save model" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
});

test("a saved resume gets its skills and details from the model", async () => {
  await settings.goto(`${extension.settingsUrl}#resume`);
  await settings.getByLabel(/Resume text/).fill("Asha Rao, asha@example.com. Ran Terraform and Kafka at Globex.");
  await settings.getByRole("button", { name: "Save profile" }).click();
  await expect.poll(() => asked.includes("save_skills") && asked.includes("save_detail")).toBe(true);
  await settings.goto(`${extension.settingsUrl}#preferences`);
  await expect(settings.getByRole("list", { name: "Your skills" }).getByText("Terraform")).toBeVisible();
  await settings.goto(`${extension.settingsUrl}#details`);
  await expect(settings.getByLabel("Email", { exact: true })).toHaveValue("asha@example.com");
  await settings.getByLabel("Full name").fill("Asha Rao");
  await settings.getByRole("button", { name: "Approve and save" }).click();
});

test("a form is filled by code, then drafted by the model when asked, and never submitted", async () => {
  const site = await context.newPage();
  await site.goto(FORM_URL);
  const popup = await context.newPage();
  await popup.goto(extension.popupUrl);
  await site.bringToFront(); // the popup runs in a tab here, so the form must be in front
  await popup.reload();
  asked.length = 0;
  await popup.getByRole("button", { name: "Fill this form" }).evaluate((button) => button.click());

  const panel = site.locator("parakh-fill");
  await expect(site.locator('input[name="name"]')).toHaveValue("Asha Rao");
  await expect(site.locator('input[name="email"]')).toHaveValue("asha@example.com");
  expect(asked).toEqual([]); // no AI without being asked
  await panel
    .getByRole("button", { name: /Draft with AI/ })
    .first()
    .click();
  await expect(panel.getByRole("textbox", { name: /Why do you want/ })).toHaveValue(WHY);
  expect(new Set(asked)).toEqual(new Set(["fill_application_form"]));
  expect(site.url()).toBe(FORM_URL);
});
