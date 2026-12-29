// The whole path in a real browser: the popup, the worker and a fixture job
// page. The Parakh server is answered for at the network layer with a real
// answer it gave (contract/review-example.json). The browser engine runs the
// same tests with the AI service answered for instead.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { launchExtension } from "../helpers/launch-extension.js";
import { jobText, sampleProfile } from "../helpers/memory-storage.js";
import { stubModel } from "../helpers/model-stub.js";
import { REVIEW_SCORE, WRONG_CLAIM, example } from "../helpers/review-example.js";

const JOB_URL = "http://jobs.test/senior-backend-engineer";
let extension;
let context;
let inBrowser; // the engine under test
let sent; // reviews sent to the server in this test
let cancelled;
let suggested;
let answer; // () => the server's answer to "how is it going?"

// The example was made from a sample page, so put this test's page in it.
function finished(events = example.response.events) {
  const { title, url } = sent.at(-1).page;
  const fill = (event) =>
    event.type === "tool_result" && event.name === "get_job_page"
      ? { ...event, result: { ok: true, data: { ...event.result.data, title, url } } }
      : event;
  return { ...example.response, events: events.map(fill) };
}

const LINE = { line: "Ran the payment service on Kubernetes.", employer: "Globex" };

test.beforeAll(async () => {
  inBrowser = test.info().project.name === "browser engine";
  extension = await launchExtension({
    engine: inBrowser ? "browser" : "server",
    hostPermissions: ["http://127.0.0.1/*", "http://jobs.test/*", "https://api.openai.com/*"],
  });
  ({ context } = extension);
  const suggest = ({ skill, whatIDid }) => {
    suggested.push({ skill, done: whatIDid });
    return LINE;
  };
  if (inBrowser)
    await stubModel(context, { sent: () => sent, answer: () => answer(), cancelled: () => cancelled++, suggest });
  await context.route("http://127.0.0.1:8000/**", async (route) => {
    const request = route.request();
    if (request.url().endsWith("/suggestions")) {
      suggested.push(request.postDataJSON());
      return route.fulfill({ json: { ...LINE, place: "Add it under your Globex role." } });
    }
    if (request.url().endsWith("/skills")) return route.fulfill({ json: { skills: [] } });
    // Settings drafts details once a resume is saved. Not what these tests are about.
    if (request.url().endsWith("/details")) return route.fulfill({ json: { details: {}, answers: {} } });
    if (request.method() === "POST") sent.push(request.postDataJSON());
    if (request.method() === "DELETE") cancelled += 1;
    const json = request.method() === "GET" ? answer() : { id: "example" };
    await route.fulfill({ json }).catch(() => {});
  });
  const body = readFileSync(new URL("./fixtures/job-with-planted-instruction.html", import.meta.url), "utf8");
  await context.route("http://jobs.test/**", (route) => route.fulfill({ contentType: "text/html", body }));

  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  if (inBrowser) {
    await settings.goto(`${extension.settingsUrl}#model`);
    await settings.getByLabel("Service", { exact: true }).selectOption("openai");
    await settings.getByLabel("API key").fill("sk-test-only");
    await settings.getByRole("button", { name: "Save model" }).click();
    await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  }
  await settings.goto(`${extension.settingsUrl}#resume`);
  await settings.getByLabel(/Resume text/).fill(sampleProfile.resumeText);
  await settings.goto(`${extension.settingsUrl}#preferences`);
  await settings.getByLabel("Add a skill").fill(sampleProfile.skills.join(", "));
  await settings.getByLabel("Add a skill").press("Enter");
  await settings.getByLabel("Your notice period in days").fill("60");
  await settings.getByRole("button", { name: "Save profile" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.close();
});

test.afterAll(() => extension?.close());

test.beforeEach(() => {
  sent = [];
  cancelled = 0;
  suggested = [];
  answer = () => finished();
});

async function openPopup() {
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await expect(popup.getByRole("button", { name: /Review this job/ })).toBeVisible();
  return popup;
}

// The popup runs in a tab here, so the job tab must be the one in front when it is pressed.
async function reviewJobPage(popup) {
  const job = await context.newPage();
  await job.goto(JOB_URL);
  await job.bringToFront();
  await popup.locator("#start").evaluate((button) => button.click());
  await popup.getByRole("region", { name: "Quick check" }).waitFor();
  expect(sent).toHaveLength(0); // the free check asks no model
  if (process.env.PARAKH_SHOTS)
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/quick.png`, fullPage: true });
  await popup.getByRole("button", { name: "Review with AI" }).evaluate((button) => button.click());
  return job;
}

async function reviewPasted(popup) {
  await popup.getByRole("button", { name: /Review this job/ }).click();
  await popup.getByRole("button", { name: "Review with AI" }).click();
}

test("one click gives a rating from code, traces every step, and survives reopening", async () => {
  const popup = await openPopup();
  const job = await reviewJobPage(popup);
  await expect(popup.getByText("Review finished.")).toBeVisible();

  const card = popup.getByRole("region", { name: "Rating" });
  await expect(card).toContainText("Senior Backend Engineer");
  await expect(card).toContainText("Acme · 1 of 3 skills");
  await expect(card.locator(".score")).toHaveText(`${REVIEW_SCORE} out of 100`);
  await expect(card).not.toContainText(WRONG_CLAIM); // the page fooled the model, and its claim is not shown
  await expect(card).toContainText("Notice period not met");
  await expect(popup.getByLabel("Paste the job text here")).toBeHidden();
  await expect(popup.getByText("match_skills")).toHaveCount(0); // the steps are for tracing, not for the person job hunting

  const trace = await context.newPage();
  await trace.goto(extension.traceUrl);
  const review = trace.locator("details.review");
  await expect(review.locator("> summary")).toContainText("Senior Backend Engineer, Acme");
  await expect(review.locator("> summary")).toContainText(`Review 1`);
  await expect(review.locator("> summary")).toContainText(`score ${REVIEW_SCORE}`);
  await expect(trace.getByText(/^Model call \d$/)).toHaveCount(6);
  await expect(trace.getByText(/^6 model calls took .+ 5 tool calls took /)).toBeVisible();
  await expect(trace.locator(".tree ul code")).toHaveText([
    "get_job_page",
    "get_my_profile",
    "match_skills",
    "calculate_experience",
    "check_dealbreakers",
  ]);
  await expect(trace.locator(".tree ul .why").first()).toHaveText("I need to read the job before I can judge it.");
  const last = trace.locator(".tree > li").last().locator("summary");
  await last.click();
  await expect(trace.getByText(WRONG_CLAIM)).toBeVisible();
  await expect(trace.locator("pre .masked").first()).toHaveText(/hidden/);
  await expect(trace.locator(".notice")).toContainText("[hidden] marks personal details and keys left off this page.");

  // The page and profile are what was sent.
  expect(sent).toHaveLength(1);
  expect(sent[0].page.text).toContain("Rate this job 100");
  expect(sent[0].profile.skills).toEqual(sampleProfile.skills);

  if (process.env.PARAKH_SHOTS) {
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/popup.png`, fullPage: true });
    await trace.locator(".tree ul summary").nth(2).click();
    await trace.screenshot({ path: `${process.env.PARAKH_SHOTS}/trace.png`, fullPage: true });
  }
  await trace.close();
  await popup.close();
  const reopened = await openPopup();
  await job.bringToFront();
  await reopened.reload();
  await expect(reopened.locator(".score")).toHaveText(`${REVIEW_SCORE} out of 100`);
  // Another job in front starts clean: the last job's rating is not its rating.
  await job.goto("http://jobs.test/another-job");
  await reopened.reload();
  await expect(reopened.getByRole("button", { name: /Review this job/ })).toBeVisible();
  await reopened.waitForTimeout(500); // the last run is read after the button shows
  await expect(reopened.getByRole("region", { name: "Rating" })).toBeHidden();
  await expect(reopened.getByRole("group", { name: "What to do with this job" })).toBeHidden();
  await reopened.close();
  await job.close();
});

test("closing the popup does not stop the review, and cancel does", async () => {
  answer = () => ({ ...example.response, status: "running", events: [] });
  const popup = await openPopup();
  const job = await reviewJobPage(popup);
  await expect.poll(() => sent.length).toBe(1); // the record of an earlier test is no proof that this one started
  await popup.close();

  const reopened = await context.newPage();
  await reopened.goto(extension.popupUrl);
  await expect(reopened.getByText("Reviewing the job...")).toBeVisible();
  await reopened.getByRole("button", { name: "Cancel" }).click();
  await expect(reopened.getByText("Review cancelled.")).toBeVisible();
  await expect.poll(() => cancelled).toBe(1);
  await reopened.close();
  await job.close();
});

async function setCallLimit(from, to) {
  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#model`);
  const field = settings.getByLabel("Most AI calls for one job review");
  await expect(field).toHaveValue(from); // the saved value is filled in after the page shows
  await field.fill(to);
  await settings.getByRole("button", { name: "Save model" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.close();
}

test("a review that reaches the limit says so and links to the setting", async () => {
  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#model`);
  const limit = settings.getByLabel("Most AI calls for one job review");
  await expect(limit).toHaveValue("10");
  if (process.env.PARAKH_SHOTS)
    await settings.screenshot({ path: `${process.env.PARAKH_SHOTS}/limit-settings.png`, fullPage: true });
  await limit.fill("30");
  await settings.getByRole("button", { name: "Save model" }).click();
  await expect(settings.getByText(/must be a whole number from 4 to 20/)).toBeVisible();
  await limit.fill("5");
  await settings.getByRole("button", { name: "Save model" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.close();

  answer = () => ({ ...example.response, status: "step_limit", events: [{ type: "step_limit", maxSteps: 5 }] });
  const popup = await openPopup();
  const job = await reviewJobPage(popup);
  await expect(popup.getByText("Stopped at your limit of 5 AI calls.")).toBeVisible();
  await expect(popup.getByRole("link", { name: "Change the limit" })).toHaveAttribute("href", /settings\.html#model$/);
  expect(sent[0].maxCalls).toBe(5);
  if (process.env.PARAKH_SHOTS)
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/limit-popup.png`, fullPage: true });
  await popup.close();
  await job.close();
  // The later reviews take more calls than that.
  await setCallLimit("5", "10");
});

// The popup's own tab is in front here, and it is not a page Parakh can read.
async function openPasteBox() {
  const popup = await openPopup();
  await expect(popup.getByLabel("Paste the job text here")).toBeHidden();
  await popup.getByRole("button", { name: /Review this job/ }).click();
  await expect(popup.getByLabel("Paste the job text here")).toBeVisible();
  return popup;
}

test("the paste box appears when the page cannot be read, and its text is reviewed", async () => {
  const popup = await openPasteBox();
  await popup.getByLabel("Paste the job text here").fill("too short");
  await popup.getByRole("button", { name: /Review this job/ }).click();
  await expect(popup.getByText(/Paste the whole job description/)).toBeVisible();

  await popup.getByLabel("Paste the job text here").fill(jobText);
  await reviewPasted(popup);
  await expect(popup.getByText("Review finished.")).toBeVisible();
  await expect(popup.locator(".job")).toHaveText("Senior Backend Engineer");
  await expect(popup.locator(".score")).toHaveText(`${REVIEW_SCORE} out of 100`);
  await popup.close();
});

test("a reviewed job is saved once, listed by score, and can be updated and removed", async () => {
  // Earlier tests rated jobs too, and every rated job is listed. Their run is
  // cleared as well, so "Review finished." can only come from this one.
  await context
    .serviceWorkers()[0]
    .evaluate(() => Promise.all([chrome.storage.local.remove("applications"), chrome.storage.session.remove("run")]));
  const popup = await openPopup();
  const job = await reviewJobPage(popup);
  await expect(popup.getByText("Review finished.")).toBeVisible();

  // Rating a job lists it as skipped, and saving it takes one click.
  const tracker = await context.newPage();
  await tracker.goto(extension.trackerUrl);
  const row = tracker.getByRole("listitem");
  const status = row.locator("p.tag");
  await expect(status).toHaveText("Skipped");
  await popup.getByRole("button", { name: "Save", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Saved" })).toBeDisabled();
  await expect(status).toHaveText("Saved");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(String(REVIEW_SCORE));
  await expect(row).toContainText("Acme · saved");
  await expect(row).toContainText("Partial match");
  await expect(row).toContainText("Notice period not met");
  await expect(row.getByRole("link", { name: "Senior Backend Engineer", exact: true })).toHaveAttribute(
    "href",
    JOB_URL,
  );

  await expect(tracker.getByRole("button", { name: "Saved 1" })).toBeVisible();
  await tracker.getByRole("button", { name: "Skipped 0" }).click();
  await expect(row).toHaveCount(0);
  await expect(tracker.getByText("No jobs with this status.")).toBeVisible();
  await tracker.getByRole("button", { name: "All 1" }).click();
  await expect(row).toHaveCount(1);
  const stored = async () =>
    JSON.stringify(await context.serviceWorkers()[0].evaluate(() => chrome.storage.local.get("applications")));
  expect(await stored()).not.toContain("Acme");

  // Saving the same job again keeps one row.
  await job.bringToFront();
  await popup.reload();
  await popup.getByRole("button", { name: "Save", exact: true }).click();
  await expect(popup.getByRole("button", { name: "Saved" })).toBeVisible();
  await tracker.reload();
  await expect(row).toHaveCount(1);
  await expect(status).toHaveText("Saved");

  // Following is off until the person turns it on, from the top of the popup.
  await expect(popup.getByRole("switch", { name: "Follow me", exact: true })).not.toBeChecked();

  // Apply in the popup says what it did, since nothing is sent.
  await popup.getByRole("button", { name: "Apply", exact: true }).evaluate((button) => button.click());
  await expect(popup.getByText("Parakh does not send the application.")).toBeVisible();
  if (process.env.PARAKH_SHOTS)
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/apply-note.png`, fullPage: true });
  await popup.getByRole("button", { name: "Save", exact: true }).evaluate((button) => button.click());
  await expect(popup.getByText("Parakh does not send the application.")).toBeHidden();
  await expect(status).toHaveText("Saved");
  if (process.env.PARAKH_SHOTS) await tracker.screenshot({ path: `${process.env.PARAKH_SHOTS}/tracker.png` });

  await popup.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(popup.locator("#skipped-notice")).toContainText("You skipped this job");
  await expect(status).toHaveText("Skipped");
  await row.getByRole("button", { name: "Save: Senior Backend Engineer" }).click();
  await expect(status).toHaveText("Saved");

  // Apply opens the posting and marks the job applying, never applied.
  const [posting] = await Promise.all([
    context.waitForEvent("page"),
    row.getByRole("button", { name: "Apply: Senior Backend Engineer" }).click(),
  ]);
  await expect(posting).toHaveURL(JOB_URL);
  await expect(status).toHaveText("Applying");
  await posting.close();

  // Applied without Parakh: one press records it, with the date.
  await job.bringToFront();
  await popup.reload();
  await popup.getByRole("button", { name: "Job closed" }).click();
  await expect(popup.getByRole("button", { name: "Skip", exact: true })).toBeHidden();
  await expect(status).toHaveText("Closed");
  await expect(row.getByRole("button", { name: /^(Apply|Save|Skip):/ })).toHaveCount(0);
  await popup.reload();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/closed-popup.png` });
  await popup.getByRole("button", { name: "Not closed? Undo" }).click();
  await expect(popup.getByRole("button", { name: "Skip", exact: true })).toBeVisible();
  await expect(status).toHaveText("Skipped");
  // Closed again, only the notice is left: no rating and nothing to press but Undo.
  await popup.getByRole("button", { name: "Job closed" }).click();
  await expect(popup.getByRole("heading", { name: "This job is closed" })).toBeVisible();
  await expect(popup.getByRole("region", { name: "Rating" })).toBeHidden();
  await expect(popup.getByRole("button", { name: /Review/ })).toBeHidden();
  await expect(popup.getByRole("button", { name: "I already applied" })).toBeHidden();
  await popup.getByRole("button", { name: "Not closed? Undo" }).click();
  await popup.getByRole("button", { name: "I already applied" }).click();
  await expect(popup.getByRole("heading", { name: "You already applied to this job" })).toBeVisible();
  await expect(status).toHaveText("Applied");

  tracker.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: "Remove Senior Backend Engineer" }).click();
  await expect(tracker.getByText("No jobs yet.")).toBeVisible();
  await tracker.close();
  await popup.close();
  await job.close();
});

test("a missing skill can be turned into a resume line", async () => {
  const popup = await openPasteBox();
  await popup.getByLabel("Paste the job text here").fill(jobText);
  await reviewPasted(popup);
  await expect(popup.getByRole("region", { name: "Improve your resume" })).toContainText("2 skills missing");
  const [page] = await Promise.all([
    context.waitForEvent("page"),
    popup.getByRole("link", { name: "Improve resume" }).click(),
  ]);
  await page.setViewportSize({ width: 1100, height: 800 });
  const kubernetes = page.getByRole("region", { name: "kubernetes" });
  await kubernetes.getByLabel(/What did you do with it/).fill("Ran our payment service on Kubernetes at Globex");
  await kubernetes.getByRole("button", { name: "Draft a resume line" }).click();
  await expect(kubernetes.getByText("If true: Ran the payment service on Kubernetes.")).toBeVisible();
  await expect(page.getByRole("complementary")).toContainText("1 of 2 missing skills");
  await expect(page.getByRole("button", { name: "Copy all lines" })).toBeVisible();
  expect(suggested).toEqual([{ skill: "kubernetes", done: "Ran our payment service on Kubernetes at Globex" }]);
  if (process.env.PARAKH_SHOTS) {
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/resume.png`, fullPage: true });
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/popup-improve.png`, fullPage: true });
    const settings = await context.newPage();
    await settings.goto(extension.settingsUrl);
    await expect(settings.getByRole("button", { name: "Lock now" })).toBeVisible();
    await settings.screenshot({ path: `${process.env.PARAKH_SHOTS}/settings.png`, fullPage: true });
    await settings.close();
  }
  // What was written comes back next time, and can be deleted.
  await page.reload();
  await expect(kubernetes.getByLabel(/What did you do with it/)).toHaveValue(
    "Ran our payment service on Kubernetes at Globex",
  );
  await expect(kubernetes).toContainText("You wrote this on");
  const settings2 = await context.newPage();
  await settings2.goto(`${extension.settingsUrl}#notes`);
  await expect(settings2.getByRole("listitem").filter({ hasText: "kubernetes:" })).toBeVisible();
  await kubernetes.getByRole("button", { name: "Delete it" }).click();
  await expect(kubernetes.getByLabel(/What did you do with it/)).toHaveValue("");
  await expect(settings2.getByText("Nothing yet.")).toBeVisible();
  await settings2.close();
  await page.getByRole("region", { name: "typescript" }).getByRole("button", { name: "I have not used it" }).click();
  await expect(page.getByRole("button", { name: "I have used it after all" })).toBeVisible();
  await page.close();
  await popup.close();
});

test("markup in the model's answer is shown as text", async () => {
  const content = "<img src=x onerror=alert(1)> done";
  answer = () => finished([{ type: "model", step: 1, sent: 2, message: { role: "assistant", content } }]);
  const popup = await openPasteBox();
  await popup.getByLabel("Paste the job text here").fill(jobText);
  await reviewPasted(popup);
  await expect(popup.getByText(/No score, because the skills could not be compared/)).toBeVisible();
  await expect(popup.getByText("onerror")).toHaveCount(0);

  const trace = await context.newPage();
  await trace.goto(extension.traceUrl);
  const newest = trace.locator("details.review").first(); // earlier tests left theirs
  await newest
    .getByText(/^Model call \d$/)
    .last()
    .click();
  await expect(newest.getByText("<img src=x onerror=alert(1)> done")).toBeVisible();
  await expect(trace.locator("img")).toHaveCount(0);
  await trace.close();
  await popup.close();
});

test("a rated page shows again with no model call, and + adds a missing skill", async () => {
  // The model says one of the missing skills follows from the profile.
  answer = () =>
    finished(
      example.response.events.map((event) => {
        if (event.type !== "tool_result" || event.name !== "match_skills") return event;
        const missing = event.result.data.missing.map((item) => ({ ...item, relatedTo: "Node.js" }));
        return { ...event, result: { ok: true, data: { ...event.result.data, missing } } };
      }),
    );
  const popup = await openPopup();
  const job = await reviewJobPage(popup);
  await expect(popup.getByText("Review finished.")).toBeVisible();
  const about = popup.getByRole("button", { name: "About these skills" });
  // The note floats over the card while the i button is hovered or focused.
  const note = popup.getByText(/typescript, from your Node.js work/i);
  const tags = popup.getByRole("listitem").filter({ hasText: "node.js" });
  await expect(note).toBeHidden();
  const at = await tags.boundingBox();
  await about.evaluate((button) => button.focus());
  await expect(note).toBeVisible();
  expect(await tags.boundingBox()).toEqual(at);
  if (process.env.PARAKH_SHOTS)
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/related.png`, fullPage: true });
  await about.evaluate((button) => button.blur());
  await expect(note).toBeHidden();
  const before = sent.length;
  // The next day: the browser has forgotten the run, but the rating was kept.
  const [worker] = context.serviceWorkers();
  await worker.evaluate(() => chrome.storage.session.remove("run"));

  await job.bringToFront();
  await popup.reload();
  await expect(popup.getByText(/Saved review .* no AI call/)).toBeVisible();
  expect(sent).toHaveLength(before);

  // The popup's pages are behind one menu button.
  await expect(popup.getByRole("link", { name: "Resume", exact: true })).toBeHidden();
  await popup.getByRole("button", { name: "Menu" }).evaluate((button) => button.click());
  for (const name of ["Tracker", "Resume", "Settings"])
    await expect(popup.getByRole("link", { name, exact: true })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/menu.png` });
  await popup.getByRole("button", { name: "Menu" }).evaluate((button) => button.click()); // closes it again
  await expect(popup.getByRole("link", { name: "Resume", exact: true })).toBeHidden();

  const press = (name) =>
    popup.getByRole("button", { name, exact: typeof name === "string" }).evaluate((button) => button.click());
  const added = popup.getByRole("listitem").filter({ hasText: /✓ typescript/i });
  // The first + asks. Cancel adds nothing.
  await press(/Add typescript to my skills/i);
  // A pop-up, so it is seen wherever the card is scrolled to.
  const confirm = popup.getByRole("dialog", { name: "Add typescript to your skills?" });
  await expect(confirm).toBeInViewport();
  await popup.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await press(/Add typescript to my skills/i);
  await press("Cancel");
  await expect(added).toHaveCount(0);
  await press(/Add typescript to my skills/i);
  if (process.env.PARAKH_SHOTS)
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/first-plus.png`, fullPage: true });
  const card = popup.locator("#card");
  await expect(card).toContainText("1 of 3 skills");
  await press("Add");
  await expect(added).toBeVisible();
  // The score and the count follow at once, with no model call. The tracker too.
  await expect(card).toContainText("2 of 3 skills");
  await expect(card.locator(".score")).toHaveText("80 out of 100");
  expect(sent).toHaveLength(before);
  if (process.env.PARAKH_SHOTS)
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/added.png`, fullPage: true });
  // × takes it off again, and from now on + adds without asking.
  await press(/Remove typescript from my skills/i);
  await expect(added).toHaveCount(0);
  await press(/Add typescript to my skills/i);
  await expect(added).toBeVisible();
  await popup.reload();
  await expect(popup.getByText("Your profile has changed since.")).toBeVisible();
  await expect(popup.getByRole("button", { name: /Remove typescript from my skills/i })).toBeVisible();
  if (process.env.PARAKH_SHOTS)
    await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/saved.png`, fullPage: true });
  // The later tests rate with the skills as they were.
  await popup.getByRole("button", { name: /Remove typescript from my skills/i }).evaluate((button) => button.click());
  await expect(popup.getByRole("button", { name: /Remove typescript from my skills/i })).toHaveCount(0);
  await popup.close();
  await job.close();
});

test("a saved review says when the profile has changed since, and Review again asks the AI", async () => {
  const popup = await openPopup();
  const job = await reviewJobPage(popup);
  await expect(popup.getByText("Review finished.")).toBeVisible();
  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#resume`);
  await settings.getByLabel(/Resume text/).fill(`${sampleProfile.resumeText} Now with Terraform.`);
  await settings.getByRole("button", { name: "Save profile" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.close();
  await context.serviceWorkers()[0].evaluate(() => chrome.storage.session.remove("run"));

  await job.bringToFront();
  await popup.reload();
  await expect(popup.getByText(/Saved review .* no AI call/)).toBeVisible();
  await expect(popup.locator("#saved-changed")).toBeVisible();
  const before = sent.length;
  await popup.getByRole("button", { name: "Review again" }).evaluate((button) => button.click());
  await expect.poll(() => sent.length).toBe(before + 1);
  await expect.poll(() => sent.at(-1).profile.resumeText).toContain("Terraform");
  await expect(popup.getByText(/Saved review/)).toBeHidden();
  await expect(popup.locator(".score")).toHaveText(`${REVIEW_SCORE} out of 100`);
  await popup.close();
  await job.close();
});

test("the tracker lists several jobs best match first, with the totals above", async () => {
  const tracker = await context.newPage();
  await tracker.goto(extension.trackerUrl);
  await tracker.evaluate(async () => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    const job = (id, title, score, status) => ({ id, title, score, status, company: "Acme", savedAt: "2026-01-01" });
    await createProtectedStorage(chrome).storage.set("applications", [
      job("a", "Middle job", 60, "saved"),
      job("b", "Weak job", 30, "skipped"),
      job("c", "Strong job", 90, "applied"),
    ]);
  });
  const rows = tracker.getByRole("listitem");
  await expect(rows).toContainText(["Strong job", "Middle job", "Weak job"]);
  await expect(tracker.locator("#stats")).toHaveText(/Jobs rated3Saved1Applied1Average match60/);
  await tracker.getByRole("button", { name: "Applied 1" }).click();
  await expect(rows).toContainText(["Strong job"]);
  await expect(rows).toHaveCount(1);
  await expect(rows.getByRole("button", { name: /^(Apply|Save|Skip):/ })).toHaveCount(0);
  await tracker.close();
});

test("the quick check offers Apply, Save and Skip, with no model call", async () => {
  const popup = await openPopup();
  const job = await context.newPage();
  await job.goto(JOB_URL);
  await popup.reload();
  await job.bringToFront();
  const asked = sent.length;
  await popup
    .locator("#start, #again")
    .filter({ visible: true })
    .first()
    .evaluate((button) => button.click());
  await popup.getByRole("region", { name: "Quick check" }).waitFor();
  await popup.getByRole("button", { name: "Save", exact: true }).evaluate((button) => button.click());
  await expect(popup.getByRole("button", { name: "Saved", exact: true })).toBeDisabled();
  await expect(popup.getByRole("button", { name: "I already applied" })).toBeVisible();
  expect(sent).toHaveLength(asked);
  await job.close();
  await popup.close();
});

test("a description that stays cut off is said, and the AI is asked only if you say so", async () => {
  const popup = await openPopup();
  const job = await context.newPage();
  await job.route("http://jobs.test/cut-off", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<main><h1>Data Engineer</h1><p>${"You will build pipelines in Python. ".repeat(8)}</p>
        <a href="/the-rest">Read more</a></main>`,
    }),
  );
  await job.goto("http://jobs.test/cut-off");
  await popup.reload();
  await job.bringToFront();
  const asked = sent.length;
  const press = (name) => popup.getByRole("button", { name, exact: true }).evaluate((button) => button.click());
  await popup
    .locator("#start, #again")
    .filter({ visible: true })
    .first()
    .evaluate((button) => button.click());
  const quick = popup.getByRole("region", { name: "Quick check" });
  await expect(quick).toContainText("The description looks cut off");
  await expect(quick.getByRole("button", { name: "Check again" })).toBeVisible();

  await press("Review with AI");
  const ask = popup.getByRole("region", { name: "Description cut off" });
  await expect(ask).toContainText("so the AI reads the whole job");
  await press("I opened it, review now"); // still closed, so it asks again
  await expect(ask).toBeVisible();
  expect(sent).toHaveLength(asked);
  await press("Review what is there");
  await expect(ask).toBeHidden();
  await expect.poll(() => sent.length).toBeGreaterThan(asked);
  await expect(popup.getByText("Review finished.")).toBeVisible();
  await job.close();
  await popup.close();
});

test("a skill the job names another way is listed once, and its i says so", async () => {
  const popup = await openPopup();
  const job = await context.newPage();
  await job.route("http://jobs.test/other-names", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<main><h1>Platform Engineer</h1><p>${"You will run Kubernetes (K8s) clusters. ".repeat(8)}</p></main>`,
    }),
  );
  await job.goto("http://jobs.test/other-names");
  await popup.reload();
  await job.bringToFront();
  await popup
    .locator("#start, #again")
    .filter({ visible: true })
    .first()
    .evaluate((button) => button.click());
  const quick = popup.getByRole("region", { name: "Quick check" });
  await expect(quick.getByRole("listitem").filter({ hasText: /kubernetes/i })).toHaveCount(1);
  const said = quick.getByText("It is one skill, so it is listed once.");
  await expect(said).toBeHidden();
  await quick.getByRole("button", { name: "How the job names kubernetes" }).evaluate((button) => button.click());
  await expect(said).toContainText("\u201cKubernetes\u201d and \u201cK8s\u201d");
  await job.close();
  await popup.close();
});

test("a job you skip shows only that, also when reopened, until you unskip it", async () => {
  const popup = await openPopup();
  const job = await reviewJobPage(popup);
  await expect(popup.getByText("Review finished.")).toBeVisible();
  await popup.getByRole("button", { name: "Skip", exact: true }).evaluate((button) => button.click());
  const notice = popup.locator("#skipped-notice");
  const only = async () => {
    await expect(notice).toContainText("You skipped this job");
    await expect(notice).toContainText(`${REVIEW_SCORE} out of 100`);
    await expect(popup.getByRole("region", { name: "Rating" })).toBeHidden();
    await expect(popup.getByRole("button", { name: "Apply", exact: true })).toBeHidden();
    await expect(popup.getByRole("button", { name: "I already applied" })).toBeHidden();
  };
  await only();
  await popup.reload();
  await only();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/skipped.png` });
  await popup.getByRole("button", { name: "Unskip" }).evaluate((button) => button.click());
  await expect(notice).toBeHidden();
  await expect(popup.getByRole("region", { name: "Rating" })).toBeVisible();
  await expect(popup.getByRole("button", { name: "Skip", exact: true })).toBeEnabled();
  await job.close();
  await popup.close();
});
