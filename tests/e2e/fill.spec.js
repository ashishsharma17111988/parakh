// Filling an application form the way a person does it: the popup first, then
// the button left on the page. The server is played by a stub.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { launchExtension } from "../helpers/launch-extension.js";

const FORM_URL = "http://careers.test/apply";
const form = readFileSync(new URL("./fixtures/application-form.html", import.meta.url), "utf8");

let extension;
let context;
const asked = [];

test.beforeAll(async () => {
  extension = await launchExtension({ hostPermissions: ["http://127.0.0.1/*", "http://careers.test/*"] });
  context = extension.context;
  await context.route("http://127.0.0.1:8000/**", async (route) => {
    if (!route.request().url().endsWith("/forms")) return route.fulfill({ json: { skills: [] } });
    const body = route.request().postDataJSON();
    asked.push(body);
    const id = (label) => body.fields.find((field) => field.label.startsWith(label)).id;
    const why = id("Why should");
    const plan = body.useAi
      ? [{ id: why, value: "I have built these services before.", by: "draft" }]
      : [{ id: id("Full name"), value: "Asha Rao", by: "code" }];
    const left = [id("Expected salary"), id("Resume"), ...(body.useAi ? [] : [why])];
    const askable = body.useAi ? [] : [why];
    await route.fulfill({ json: { plan, left, askable, asked: body.useAi ? [why] : [], note: null } });
  });
  await context.route("http://careers.test/**", (route) => route.fulfill({ contentType: "text/html", body: form }));

  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await settings.goto(`${extension.settingsUrl}#resume`);
  await settings.getByLabel(/Resume text/).fill("Asha Rao, backend engineer.");
  await settings.getByRole("button", { name: "Save profile" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.close();
});

test.afterAll(() => extension?.close());

test("fills from the popup, leaves a button for the next page and never submits", async () => {
  const site = await context.newPage();
  await site.goto(FORM_URL);
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await site.bringToFront(); // the popup runs in a tab here, so the form must be in front
  await popup.reload();
  await expect(popup.getByRole("heading", { name: "Application form found" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/apply.png` });
  await popup.getByRole("button", { name: "Fill this form" }).evaluate((button) => button.click());

  const panel = site.locator("parakh-fill");
  await expect(panel).toContainText("Parakh filled 1 field");
  await expect(panel).toContainText("Asha Rao");
  await expect(panel).toContainText("Left for you: Expected salary, Resume");
  await expect(site.getByLabel("Full name")).toHaveValue("Asha Rao");
  await expect(site.getByLabel("Why should we hire you?")).toHaveValue("");
  expect(asked.map((body) => body.useAi)).toEqual([false]); // no AI without being asked
  // The page's questions went to the server, and nothing typed in it.
  expect(JSON.stringify(asked[0])).not.toMatch(/98000|secret-token/);
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/filled.png` });

  // A script on the page cannot press a button for the person.
  const ask = panel.getByRole("button", { name: "Ask AI for 1 question" });
  await ask.evaluate((button) => button.click());
  await site.waitForTimeout(300);
  expect(asked).toHaveLength(1);

  await ask.click();
  await expect(panel).toContainText("AI, check this");
  await expect(panel).toContainText("I have built these services before.");
  await expect(site.getByLabel("Why should we hire you?")).toHaveValue("I have built these services before.");
  expect(site.url()).toBe(FORM_URL); // nothing was submitted

  // The next page is filled from what is already known, AI answer included.
  await site.goto(`${FORM_URL}?again`);
  await panel.getByRole("button", { name: "Fill this page" }).click();
  await expect(panel).toContainText("Parakh filled");
  expect(asked.filter((body) => body.useAi)).toHaveLength(1);

  await panel.getByRole("button", { name: "Remove the Parakh button" }).click();
  await expect(panel).toHaveCount(0);
  await site.reload();
  await site.waitForTimeout(500);
  await expect(panel).toHaveCount(0);
  await site.close();
});
