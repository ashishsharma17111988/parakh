import { test, expect, chromium } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const extensionPath = resolve("src");
let context;
let userDataDir;

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), "parakh-"));
  context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium", executablePath: process.env.PARAKH_CHROME || undefined,
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
});

test.afterAll(async () => {
  await context?.close();
  rmSync(userDataDir, { recursive: true, force: true });
});

test("popup loads and the background worker answers", async () => {
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent("serviceworker");
  const extensionId = new URL(worker.url()).host;

  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup/popup.html`);

  await expect(page.getByRole("heading", { name: "Parakh" })).toBeVisible();
  await expect(page.getByText("Create a passphrase in settings to get started.")).toBeVisible();

  const settings = await context.newPage();
  await settings.goto(`chrome-extension://${extensionId}/settings/settings.html`);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Lock now" })).toBeVisible();

  await page.reload();
  await expect(page.getByText("Version 0.1.0")).toBeVisible();
  await expect(page.getByText("Ready")).toBeVisible();

  await settings.getByRole("button", { name: "Lock now" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Parakh is locked" })).toBeVisible();
  await page.getByLabel("Passphrase", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("Ready")).toBeVisible();
});
