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
  await expect(settings.getByLabel("Follow me", { exact: true })).toBeChecked();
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
  await expect(popup.locator("#app-bar").getByRole("switch", { name: "Follow me", exact: true })).toBeChecked();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/switch-on.png` });
  await popup.getByRole("button", { name: /Did you finish applying/ }).evaluate((button) => button.click());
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

  // The job page says so too, and Undo on the notice reopens the job.
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await job.bringToFront();
  await popup.reload();
  await expect(popup.getByRole("heading", { name: "This job is closed" })).toBeVisible();
  await expect(popup.getByText(/Data Engineer at Acme no longer accepts applications\. Parakh saw/)).toBeVisible();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/closed-popup-after.png` });
  const undo = popup.getByRole("button", { name: "Not closed? Undo" });
  await undo.evaluate((button) => button.click());
  await expect(popup.getByRole("button", { name: "Review this job" })).toBeVisible();
  await expect(popup.getByRole("heading", { name: "This job is closed" })).toBeHidden();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/closed-popup-before.png` });
  await popup.close();

  const tracker = await context.newPage();
  await tracker.goto(extension.trackerUrl);
  const row = tracker.getByRole("listitem").filter({ hasText: "Data Engineer" });
  await expect(row.getByText("Skipped", { exact: true })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await tracker.screenshot({ path: `${process.env.PARAKH_SHOTS}/closed-tracker.png` });
});

test("Parakh opens on the page, minimizes, closes and moves to a tab", async () => {
  const site = await extension.context.newPage();
  await site.setViewportSize({ width: 1000, height: 700 });
  await site.goto("http://careers.test/float");
  await expect(site.locator("parakh-float")).toHaveCount(1);
  const panel = () => site.frames().find((frame) => frame.url().endsWith("/popup/popup.html"));
  const icon = () => site.mouse.click(1000 - 40, 700 - 48); // the shadow root is closed
  // The box from an earlier job arrives a moment after the page and draws over
  // the icon, so it is removed first.
  const fill = site.locator("parakh-fill");
  const remove = fill.getByRole("button", { name: "Remove the Parakh button" });
  await remove.click();
  await expect(fill).toHaveCount(0);
  await expect(async () => {
    await icon();
    expect(panel()).toBeTruthy();
  }).toPass();
  await expect(panel().getByRole("heading", { name: "Parakh" })).toBeVisible();
  await expect(panel().getByRole("button", { name: "Menu" })).toBeVisible();
  // A page's pop-up window covers everything else, so the panel moves inside it.
  await panel().getByRole("button", { name: "Minimize" }).click();
  await site.evaluate(() => {
    const popup = document.body.appendChild(document.createElement("dialog"));
    popup.showModal();
  });
  await expect(site.locator("dialog parakh-float")).toHaveCount(1);
  await expect(async () => {
    await icon();
    await expect(panel().getByRole("button", { name: "Minimize" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await panel().getByRole("button", { name: "Minimize" }).click(); // it takes clicks in there
  await site.evaluate(() => document.querySelector("dialog").remove());
  await expect(site.locator("html > parakh-float")).toHaveCount(1);
  await expect(async () => {
    await icon();
    await expect(panel().getByRole("button", { name: "Minimize" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  // A box asked for while the panel is open stays out of its way.
  const asker = await extension.context.newPage();
  await asker.goto(extension.settingsUrl);
  await asker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/float" });
    const { showFillPanel } = await import("../ports/fill-panel.js");
    const state = { mode: "done", values: [], open: [], left: [] };
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: showFillPanel, args: [state] });
  });
  await asker.close();
  await site.bringToFront();
  await expect(fill).toHaveCount(1);
  await expect(fill).toBeHidden();
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/floating-open.png` });

  // A click on the page, and the minimize button, both keep the panel for later.
  await panel().evaluate(() => (document.body.dataset.kept = "yes"));
  await site.mouse.click(200, 400);
  await expect(fill).toBeVisible();
  // The box draws over the icon wherever it was dragged, so its words stay readable.
  const layer = (tag) =>
    site.locator(tag).evaluate((node) => Number(node.ownerDocument.defaultView.getComputedStyle(node).zIndex));
  expect(await layer("parakh-fill")).toBeGreaterThan(await layer("parakh-float"));
  // The Fill box stays above the icon in the corner.
  const box = await fill.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(700 - 24 - 48);
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/icon-corner.png` });
  // While the box is open the icon is its own: it folds the box and shows it again.
  await icon();
  await expect(fill.locator(".box")).toBeHidden();
  await icon();
  await expect(fill.locator(".box")).toBeVisible();
  // With the box removed the icon opens Parakh again, as it was.
  await fill.getByRole("button", { name: "Remove the Parakh button" }).click();
  await expect(fill).toHaveCount(0);
  await icon();
  await expect(fill).toHaveCount(0);
  await expect(panel().getByRole("button", { name: "Minimize" })).toBeVisible();
  expect(await panel().evaluate(() => document.body.dataset.kept)).toBe("yes");

  const [view] = await Promise.all([
    extension.context.waitForEvent("page"),
    panel().getByRole("button", { name: "Open in a new tab" }).click(),
  ]);
  await view.setViewportSize({ width: 1000, height: 700 });
  await expect(view.getByRole("link", { name: "Tracker" })).toBeVisible();
  await expect(view.getByRole("button", { name: "Menu" })).toHaveCount(0);
  // It still works on the job's page, which has a form to fill.
  await expect(view.getByRole("button", { name: "Fill this form" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await view.screenshot({ path: `${process.env.PARAKH_SHOTS}/tab-view.png` });
  await view.close();

  await site.bringToFront();
  await icon();
  await panel().getByRole("button", { name: "Close" }).click();
  await expect(site.locator("parakh-float")).toHaveCount(0);

  // The toolbar icon brings it back. A test cannot click it, so it sends what the click sends.
  const settings = await extension.context.newPage();
  await settings.goto(extension.settingsUrl);
  const popup = await settings.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/float" });
    await chrome.tabs.sendMessage(tab.id, { parakh: "open" });
    return chrome.action.getPopup({ tabId: tab.id });
  });
  expect(popup).toBe("");
  await expect.poll(panel).toBeTruthy();
});

test("closed stays closed on the whole site, until the toolbar icon opens it", async () => {
  const { context } = extension;
  await context.route("https://careers.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>A job</h1>" }),
  );
  const site = await context.newPage();
  await site.setViewportSize({ width: 1000, height: 700 });
  await site.goto("https://careers.test/closed");
  const float = site.locator("parakh-float");
  await expect(float).toHaveCount(1);
  await site.waitForTimeout(300);
  // A box left from an earlier job draws over the icon until it is removed.
  const remove = site.locator("parakh-fill").getByRole("button", { name: "Remove the Parakh button" });
  if (await remove.count()) await remove.click();
  await site.mouse.move(1000 - 40, 700 - 48); // the shadow root is closed
  await site.mouse.click(1000 - 21, 700 - 67);
  await expect(float).toHaveCount(0);
  await site.reload();
  await site.waitForTimeout(500);
  await expect(float).toHaveCount(0);

  // Nor on another page of the site.
  await site.goto("https://careers.test/other");
  await site.waitForTimeout(500);
  await expect(float).toHaveCount(0);

  await site.goto("https://careers.test/closed");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "https://careers.test/closed" });
    await chrome.tabs.sendMessage(tab.id, { parakh: "open" });
  });
  await expect(float).toHaveCount(1);
  await site.reload();
  await expect(float).toHaveCount(1);
  await site.close();
  await settings.close();
});

test("closed on a job site is closed for that job only", async () => {
  const { context } = extension;
  await context.route("https://www.naukri.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>A job</h1>" }),
  );
  const site = await context.newPage();
  await site.setViewportSize({ width: 1000, height: 700 });
  await site.goto("https://www.naukri.com/job-listings-one");
  const float = site.locator("parakh-float");
  await expect(float).toHaveCount(1);
  await site.waitForTimeout(300);
  // A box left from an earlier job draws over the icon until it is removed.
  const remove = site.locator("parakh-fill").getByRole("button", { name: "Remove the Parakh button" });
  if (await remove.count()) await remove.click();
  await site.mouse.move(1000 - 40, 700 - 48); // the shadow root is closed
  await site.mouse.click(1000 - 21, 700 - 67);
  await expect(float).toHaveCount(0);
  await site.reload();
  await site.waitForTimeout(500);
  await expect(float).toHaveCount(0);
  await site.goto("https://www.naukri.com/job-listings-two");
  await expect(float).toHaveCount(1);
  await site.close();
});

test("fills a form that another site holds in a frame", async () => {
  const { context } = extension;
  await context.route("http://forms.test/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<label>Full name <input></label><label>Email <input></label><label>Resume <input type="file"></label>`,
    }),
  );
  await context.route("http://careers.test/framed", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<h1>Apply</h1><iframe src="http://forms.test/embed" width="600" height="400"></iframe>`,
    }),
  );
  await context.route("http://127.0.0.1:8000/forms", (route) => {
    const { fields } = route.request().postDataJSON();
    const name = fields.find((field) => field.label === "Full name");
    return route.fulfill({
      json: { plan: [{ id: name.id, value: "Asha Rao", by: "code" }], left: [], askable: [], asked: [], note: null },
    });
  });
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    await createProtectedStorage(chrome).storage.set("profile", { resumeText: "Engineer" });
  });
  const site = await context.newPage();
  await site.goto("http://careers.test/framed");
  const form = site.frameLocator("iframe[src='http://forms.test/embed']");
  await expect(form.getByLabel("Full name")).toBeVisible();
  await settings.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/framed" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  await expect(form.getByLabel("Full name")).toHaveValue("Asha Rao");
  await expect(site.locator("parakh-fill")).toContainText("Parakh filled 1 field");
  await site.close();
  await settings.close();
});

test("the icon can be dragged out of the way, and stays there", async () => {
  const site = await extension.context.newPage();
  await site.setViewportSize({ width: 1000, height: 700 });
  await site.goto("http://careers.test/move");
  await expect(site.locator("parakh-float")).toHaveCount(1);
  const panel = () => site.frames().find((frame) => frame.url().endsWith("/popup/popup.html"));
  const corner = { x: 1000 - 40, y: 700 - 48 }; // the shadow root is closed
  const there = { x: 100, y: 200 };

  await site.waitForTimeout(300); // the icon is drawn once its saved place is read
  await site.mouse.move(corner.x, corner.y);
  await site.mouse.down();
  await site.mouse.move(there.x, there.y, { steps: 8 });
  await site.mouse.up();
  expect(panel()).toBeFalsy(); // a drag is not a click

  await site.reload();
  await expect(site.locator("parakh-float")).toHaveCount(1);
  await site.waitForTimeout(300);
  await site.mouse.click(corner.x, corner.y);
  await site.waitForTimeout(300);
  expect(panel()).toBeFalsy(); // no longer in the corner
  await site.mouse.click(there.x, there.y);
  await expect.poll(panel).toBeTruthy();
  const box = await (await panel().frameElement()).boundingBox();
  expect(box.x).toBeLessThan(20); // opens on the icon's side
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/moved.png` });

  // The arrow keys move it too, and it never leaves the window.
  await panel().getByRole("button", { name: "Minimize" }).click();
  await site.mouse.move(there.x, there.y);
  await site.mouse.down();
  await site.mouse.move(2000, 2000, { steps: 4 });
  await site.mouse.up();
  await site.keyboard.press("ArrowUp");
  await site.mouse.click(1000 - 24, 700 - 40);
  await expect.poll(async () => (await panel().frameElement()).isVisible()).toBe(true);
  await site.close();
});

test("a skipped job says so on its own page, with no click, and can be undone there", async () => {
  const { context } = extension;
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async (url) => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    const job = { id: "j3", title: "Backend Engineer", company: "Acme", url, status: "skipped", score: 42 };
    const skippedAt = "2026-01-02T10:00:00Z";
    await createProtectedStorage(chrome).storage.set("applications", [{ ...job, skippedAt, savedAt: "2026-01-01" }]);
  }, JOB_URL);
  await settings.close();

  const page = await context.newPage();
  await page.goto(JOB_URL);
  const panel = page.locator("parakh-fill");
  await expect(panel).toContainText("You skipped this job");
  await expect(panel).toContainText("Not a match: 42 out of 100.");
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/skipped-notice.png` });

  // The site moves on to another job without loading a page.
  await page.evaluate(() => {
    window.history.pushState({}, "", "/data-scientist");
    document.title = "Data Scientist";
  });
  await expect(panel).toHaveCount(0);
  await page.goto(JOB_URL);
  await panel.getByRole("button", { name: "Not skipped? Undo" }).click();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(1000);
  await expect(panel).toHaveCount(0);
  await page.close();
});

test("Review this job, pressed in the box on the page, runs the free check in Parakh's panel", async () => {
  const site = await extension.context.newPage();
  await site.goto("http://jobs.test/review-from-box");
  await expect(site.locator("parakh-float")).toHaveCount(1);
  // Enough of a posting for the free check to read.
  await site.evaluate(() => {
    const posting = "We are hiring a backend engineer to build Python services on Kubernetes. ".repeat(12);
    document.body.appendChild(document.createElement("p")).textContent = posting;
  });
  // A panel left on another page must not take the request for itself.
  const other = await extension.context.newPage();
  await other.goto("http://jobs.test/another");
  await expect(other.locator("parakh-float")).toHaveCount(1);
  await other.evaluate(() => document.body.style.setProperty("height", "600px"));
  const asker = await extension.context.newPage();
  await asker.goto(extension.settingsUrl);
  await asker.evaluate(async () => {
    const [kept] = await chrome.tabs.query({ url: "http://jobs.test/another" });
    await chrome.tabs.sendMessage(kept.id, { parakh: "open" });
    const { createProtectedStorage } = await import("../vault/compose.js");
    const profile = { resumeText: "Backend engineer. Python and Kubernetes.", skills: ["Python"] };
    await createProtectedStorage(chrome).storage.set("profile", profile);
    const [tab] = await chrome.tabs.query({ url: "http://jobs.test/review-from-box" });
    const { showFillPanel } = await import("../ports/fill-panel.js");
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: showFillPanel, args: [{ mode: "moved" }] });
  });
  await asker.close();
  await expect.poll(() => other.frames().some((frame) => frame.url().endsWith("/popup/popup.html"))).toBe(true);
  await site.bringToFront();
  await site.locator("parakh-fill").getByRole("button", { name: "Review this job" }).click();
  const panel = () => site.frames().find((frame) => frame.url().endsWith("/popup/popup.html"));
  await expect.poll(panel).toBeTruthy();
  await expect(panel().getByRole("button", { name: "Review with AI" })).toBeVisible();
  await site.close();
  await other.close();
});
