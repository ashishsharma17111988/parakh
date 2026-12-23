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
  await settings.goto(settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Lock now" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Review this job" })).toBeVisible();
  await page.getByRole("button", { name: "Review this job" }).click();
  await expect(page.getByText("No resume is saved yet. Add it in Parakh settings.")).toBeVisible();

  await settings.getByRole("button", { name: "Lock now" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Parakh is locked" })).toBeVisible();
  await page.getByLabel("Passphrase", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("button", { name: "Review this job" })).toBeVisible();
});

test("chrome is given the job pages on which to light the icon", async () => {
  const worker = extension.context.serviceWorkers()[0];
  const rules = () => worker.evaluate(() => new Promise((done) => chrome.declarativeContent.onPageChanged.getRules(undefined, done)));
  await expect.poll(async () => (await rules()).length).toBe(1);
  expect((await rules())[0].conditions.length).toBeGreaterThan(5);
});

test("settings says what the two icon colours mean", async () => {
  const page = await extension.context.newPage();
  await page.goto(extension.settingsUrl);
  await expect(page.getByRole("heading", { name: "What the toolbar icon means" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/icon-note.png`, fullPage: true });
  await page.close();
});
