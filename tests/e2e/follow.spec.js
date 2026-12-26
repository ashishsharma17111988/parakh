// Following a reviewed job to the company's website. Access to all websites is
// granted in a copy of the manifest, since a test cannot press Chrome's prompt.
import { test, expect } from "@playwright/test";
import { launchExtension } from "../helpers/launch-extension.js";

const JOB_URL = "http://jobs.test/backend-engineer";
const pages = {
  "jobs.test": `<h1>Backend Engineer</h1><p>Acme</p>
    <a href="http://careers.test/apply" target="_blank" rel="noopener noreferrer">Apply</a>`,
  // Filled in after the page has loaded, as single page career sites do.
  "closed.test": `<main></main><script>setTimeout(() => (document.querySelector("main").textContent = "This job is no longer accepting applications."), 1500)</script>`,
  "careers.test": `<form><label>Full name <input></label><label>Email <input></label><label>Phone <input></label></form>`,
};
let extension;

test.beforeAll(async () => {
  extension = await launchExtension({ hostPermissions: ["http://*/*", "https://*/*"] });
  const { context } = extension;
  await context.route(/(jobs|careers|closed)\.test/, (route) =>
    route.fulfill({ contentType: "text/html", body: pages[new URL(route.request().url()).hostname] }),
  );
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Create passphrase" })).toBeHidden();
  await expect(settings.getByLabel("Follow me to company sites")).toBeChecked();
  await settings.evaluate(async (url) => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    const job = { id: "j1", title: "Backend Engineer", company: "Acme", url, status: "skipped", score: 80 };
    await createProtectedStorage(chrome).storage.set("applications", [{ ...job, savedAt: "2026-01-01" }]);
  }, JOB_URL);
  await settings.close();
});

test.afterAll(() => extension?.close());

test("the job follows to the company tab, and the popup says when it was already applied to", async () => {
  const { context } = extension;
  const job = await context.newPage();
  await job.goto(JOB_URL);
  const [company] = await Promise.all([context.waitForEvent("page"), job.getByRole("link", { name: "Apply" }).click()]);
  const panel = company.locator("parakh-fill");
  await expect(panel).toContainText("Applying: Backend Engineer");
  await expect(panel).toContainText("Acme · opened from jobs.test");
  await expect(panel.getByRole("button", { name: "Fill this page" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await company.screenshot({ path: `${process.env.PARAKH_SHOTS}/follow.png` });
  await company.close();

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await expect(popup.getByText("Parakh follows you to company sites")).toBeVisible();
  await expect(popup.getByRole("button", { name: "Stop following" })).toBeVisible();
  await popup
    .getByRole("button", { name: "Yes, applied: Backend Engineer at Acme" })
    .evaluate((button) => button.click());
  await job.bringToFront();
  await popup.reload();
  await expect(popup.getByRole("heading", { name: "You already applied to this job" })).toBeVisible();
  await expect(popup.getByText(/Backend Engineer at Acme, on /)).toBeVisible();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/already.png` });
});

test("a company page that takes no more applications marks the job Closed", async () => {
  const { context } = extension;
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    const job = { id: "j2", title: "Data Engineer", company: "Acme", status: "skipped", score: 70 };
    const url = "http://jobs.test/data-engineer";
    await createProtectedStorage(chrome).storage.set("applications", [{ ...job, url, savedAt: "2026-01-01" }]);
  });
  await settings.close();

  const job = await context.newPage();
  await job.goto("http://jobs.test/data-engineer");
  await job.setContent('<a href="http://closed.test/apply" target="_blank">Apply</a>');
  const [company] = await Promise.all([context.waitForEvent("page"), job.getByRole("link", { name: "Apply" }).click()]);
  const panel = company.locator("parakh-fill");
  await expect(panel).toContainText("This job is closed");
  await expect(panel).toContainText("Data Engineer at Acme no longer accepts applications.");
  await expect(panel.getByRole("button", { name: "Undo" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await company.screenshot({ path: `${process.env.PARAKH_SHOTS}/closed.png` });

  const tracker = await context.newPage();
  await tracker.goto(extension.trackerUrl);
  const row = tracker.getByRole("listitem").filter({ hasText: "Data Engineer" });
  await expect(row.getByText("Closed", { exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: /^(Apply|Save|Skip):/ })).toHaveCount(0);
  if (process.env.PARAKH_SHOTS) await tracker.screenshot({ path: `${process.env.PARAKH_SHOTS}/closed-tracker.png` });
});

test("the popup offers to follow until the offer is dismissed", async () => {
  const fresh = await launchExtension();
  const settings = await fresh.context.newPage();
  await settings.goto(fresh.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Create passphrase" })).toBeHidden();
  const popup = await fresh.context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(fresh.popupUrl);
  await expect(popup.getByRole("button", { name: "Follow me across tabs" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/offer.png` });
  await popup.getByRole("button", { name: "Dismiss" }).click();
  await expect(popup.getByRole("button", { name: "Follow me across tabs" })).toBeHidden();
  await popup.reload();
  await expect(popup.getByRole("button", { name: "Review this job" })).toBeVisible();
  await expect(popup.getByRole("button", { name: "Follow me across tabs" })).toBeHidden();
  await fresh.close();
});
