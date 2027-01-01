import { test, expect } from "@playwright/test";
import { launchExtension } from "../helpers/launch-extension.js";

let extension;

test.beforeAll(async () => {
  extension = await launchExtension();
});

test.afterAll(() => extension?.close());

test("popup loads and the background worker answers", async () => {
  const { context, popupUrl, settingsUrl } = extension;
  const page = await context.newPage();
  await page.goto(popupUrl);

  await expect(page.getByRole("heading", { name: "Parakh" })).toBeVisible();
  await expect(page.getByText("Create a passphrase in settings to get started.")).toBeVisible();

  const settings = await context.newPage();
  // A test cannot answer the browser's prompt, so it records what was asked for.
  await settings.addInitScript(() => {
    chrome.permissions.request = async ({ origins }) => {
      window.sessionStorage.setItem("asked", JSON.stringify(origins));
      return false;
    };
  });
  await settings.goto(settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Lock now" })).toBeVisible();
  // Setting up asks to follow, and saying no leaves the switch off.
  expect(await settings.evaluate(() => window.sessionStorage.getItem("asked"))).toBe('["http://*/*","https://*/*"]');
  await expect(settings.getByRole("switch", { name: "Follow me" })).not.toBeChecked();

  await page.reload();
  // Both are offered even where no form is spotted, with Review the likelier one.
  await expect(page.getByRole("button", { name: "Fill this form" })).toHaveClass("secondary");
  await expect(page.getByRole("button", { name: "Review this job" })).toBeVisible();
  await page.getByRole("button", { name: "Review this job" }).click();
  await expect(page.getByText("Add your resume or LinkedIn profile in Parakh settings first.")).toBeVisible();

  await settings.getByRole("button", { name: "Lock now" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Parakh is locked" })).toBeVisible();
  await page.getByLabel("Passphrase", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("button", { name: "Review this job" })).toBeVisible();
});

test("chrome is given the job pages on which to light the icon", async () => {
  const worker = extension.context.serviceWorkers()[0];
  const rules = () =>
    worker.evaluate(() => new Promise((done) => chrome.declarativeContent.onPageChanged.getRules(undefined, done)));
  await expect.poll(async () => (await rules()).length).toBe(1);
  expect((await rules())[0].conditions.length).toBeGreaterThan(5);
});

test("settings says what the two icon colours mean", async () => {
  const page = await extension.context.newPage();
  await page.goto(`${extension.settingsUrl}#about`);
  await page.getByRole("tab", { name: "Toolbar icon" }).click();
  await expect(page.getByRole("heading", { name: "What the toolbar icon means" })).toBeVisible();
  if (process.env.PARAKH_SHOTS)
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/icon-note.png`, fullPage: true });
  await page.close();
});

test("About explains Parakh in tabs, worked by click or arrow keys", async () => {
  const page = await extension.context.newPage();
  await page.goto(`${extension.settingsUrl}#about`);
  const tab = (name) => page.getByRole("tab", { name });
  await expect(tab("Overview")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "How it helps" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What it does" })).toBeHidden();
  await tab("Overview").press("ArrowRight");
  await expect(tab("Features")).toBeFocused();
  await expect(page.getByRole("heading", { name: "What it does" })).toBeVisible();
  await tab("Features").press("ArrowLeft");
  await tab("Overview").press("ArrowLeft"); // round to the last
  await expect(tab("Toolbar icon")).toBeFocused();
  await tab("Screenshots and video").click();
  await expect(page.getByRole("link", { name: "Watch Parakh in 3 minutes" })).toHaveAttribute("href", /youtu\.be/);
  const shots = page.getByRole("tabpanel").getByRole("img");
  await expect(shots).toHaveCount(3);
  for (const shot of await shots.all()) await expect(shot).toHaveJSProperty("complete", true);
  expect(await shots.evaluateAll((all) => all.every((one) => one.naturalWidth > 0))).toBe(true);
  await page.close();
});

test("About and privacy pages give the support address", async () => {
  const page = await extension.context.newPage();
  const mail = page.getByRole("link", { name: "support@uvassolutions.com" });
  await page.goto(`${extension.settingsUrl}#about`);
  await expect(page.getByText(/Version \d+\.\d+\.\d+/)).toBeVisible();
  await expect(mail).toHaveAttribute("href", "mailto:support@uvassolutions.com");
  await page.goto(`${extension.settingsUrl}#security`);
  await expect(mail).toBeVisible();
  if (process.env.PARAKH_SHOTS)
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/contact.png`, fullPage: true });
  await page.goto(`${extension.settingsUrl}#about`);
  if (process.env.PARAKH_SHOTS)
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/about.png`, fullPage: true });
});

test("the chosen model is saved encrypted and its key is never shown again", async () => {
  const page = await extension.context.newPage();
  await page.goto(extension.settingsUrl);
  await expect(page.getByRole("link", { name: /AI model Not chosen yet/ })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/settings-list.png` });
  await page.getByRole("link", { name: /AI model/ }).click();
  await page.getByLabel("Service", { exact: true }).selectOption("claude");
  await expect(page.getByText("Sign in at platform.claude.com")).toBeVisible();
  await page.getByLabel("API key").fill("sk-ant-distinctive");
  await page.getByRole("button", { name: "Save model" }).click();
  await expect(page.getByRole("link", { name: /AI model Claude/ })).toBeVisible();
  await page.getByRole("link", { name: /AI model/ }).click();
  await expect(page.getByLabel("API key")).toHaveValue("");
  const [worker] = extension.context.serviceWorkers();
  expect(JSON.stringify(await worker.evaluate(() => chrome.storage.local.get(null)))).not.toContain(
    "sk-ant-distinctive",
  );
  let sent;
  let answer;
  const held = new Promise((resolve) => (answer = resolve));
  await extension.context.route("http://127.0.0.1:8000/connection", async (route) => {
    sent = route.request().postDataJSON();
    await held;
    return route.fulfill({ json: { ok: true } });
  });
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByRole("button", { name: "Testing" })).toBeDisabled();
  await expect(page.getByRole("status").filter({ hasText: "Testing connection" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/testing.png` });
  answer();
  await expect(page.getByText("Connected. The model is ready.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Test connection" })).toBeEnabled();
  expect(sent.model).toMatchObject({ provider: "claude", apiKey: "sk-ant-distinctive" });
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/settings-model.png` });
  // A wrong key or model: the server's reason is shown on the page.
  const reason = "OpenAI has no model called gpt-wrong for this key. Check Model name in Parakh settings.";
  await extension.context.unroute("http://127.0.0.1:8000/connection");
  await extension.context.route("http://127.0.0.1:8000/connection", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 502, json: { detail: reason } });
  });
  await page.getByLabel("Service", { exact: true }).selectOption("openai");
  await page.getByLabel("API key").fill("sk-wrong");
  await page.getByLabel("Model name").fill("gpt-wrong");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(reason)).toBeVisible();
  expect(sent.model).toMatchObject({ provider: "openai", model: "gpt-wrong" });
  await page.close();
});
