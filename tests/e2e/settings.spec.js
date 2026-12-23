import { test, expect, chromium } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { makeDocx, makePdf } from "../helpers/make-files.js";

const extensionPath = resolve("src");
let context;
let userDataDir;
let settingsUrl;

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), "parakh-"));
  context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium", executablePath: process.env.PARAKH_CHROME || undefined,
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent("serviceworker");
  settingsUrl = `chrome-extension://${new URL(worker.url()).host}/settings/settings.html`;
});

test.afterAll(async () => {
  await context?.close();
  rmSync(userDataDir, { recursive: true, force: true });
});

const asFile = (name, buffer) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(buffer) });

test("uploading a PDF, a Word file and a text file fills the resume box", async () => {
  const page = await context.newPage();
  await page.goto(settingsUrl);
  const resume = page.getByLabel(/Resume text/);

  await page.getByLabel(/Upload a PDF/).setInputFiles(asFile("cv.pdf", makePdf(["Asha Rao", "Backend engineer with Node.js"])));
  await expect(resume).toHaveValue(/Backend engineer with Node\.js/);

  await page.getByLabel(/Upload a PDF/).setInputFiles(asFile("cv.docx", makeDocx(["Word resume: Kubernetes and Docker"])));
  await expect(resume).toHaveValue(/Kubernetes and Docker/);

  await page.getByLabel(/Upload a PDF/).setInputFiles(asFile("cv.txt", "Plain text resume with SQL and Python"));
  await expect(resume).toHaveValue(/SQL and Python/);

  await page.getByLabel(/Upload a PDF/).setInputFiles(asFile("cv.png", "x"));
  await expect(page.getByText(/reads PDF, Word/)).toBeVisible();
  await page.close();
});

test("the profile saves and survives a reload, and bad input shows errors", async () => {
  const page = await context.newPage();
  await page.goto(settingsUrl);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("alert")).toContainText("Add your resume");

  await page.getByLabel(/Resume text/).fill("Backend engineer, six years of Node.js and SQL.");
  await page.getByLabel("Skills, separated by commas").fill("Node.js, SQL");
  await page.getByLabel("Your notice period in days").fill("60");
  await page.getByLabel("Remote").check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved on this computer.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel(/Resume text/)).toHaveValue(/six years/);
  await expect(page.getByLabel("Skills, separated by commas")).toHaveValue("Node.js, SQL");
  await expect(page.getByLabel("Remote")).toBeChecked();
  await page.close();
});

test("only a linkedin profile address can be opened", async () => {
  const page = await context.newPage();
  await page.goto(settingsUrl);
  await page.getByLabel("Profile address").fill("https://example.com/in/someone");
  await page.getByRole("button", { name: "Open my profile" }).click();
  await expect(page.getByText(/should look like https:\/\/www\.linkedin\.com/)).toBeVisible();
  await page.close();
});

test("the key is saved through the worker and never shown again", async () => {
  const page = await context.newPage();
  await page.goto(settingsUrl);
  await expect(page.getByText("No key saved yet.")).toBeVisible();

  await page.getByRole("textbox", { name: "OpenAI key" }).fill("not a key");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText(/does not look like an OpenAI key/)).toBeVisible();

  const key = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789";
  await page.getByRole("textbox", { name: "OpenAI key" }).fill(key);
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("A key is saved.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "OpenAI key" })).toHaveValue("");
  expect(await page.content()).not.toContain(key);

  await page.getByRole("button", { name: "Remove key" }).click();
  await expect(page.getByText("No key saved yet.")).toBeVisible();
  await page.close();
});
