// Nothing of Parakh is played by a stub here: the extension talks to the real
// Python server, and only the AI service behind it is scripted. This is what
// notices when one side changes and the other does not. The tests are one
// story, in order, as a person would go through it.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { startFakeModel } from "../helpers/fake-model.js";
import { launchExtension } from "../helpers/launch-extension.js";
import { startPythonServer } from "../helpers/python-server.js";
import { REVIEW_SCORE, WRONG_CLAIM } from "../helpers/review-example.js";

const RESUME =
  "Asha Rao, asha@example.com. Backend engineer. Built services in Node.js and PostgreSQL. Deployed on AWS with Docker.";
const PRIVATE_SALARY = "24 LPA";
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test.describe.configure({ mode: "serial" });

let extension;
let context;
let model;
let server;

test.beforeAll(async () => {
  model = await startFakeModel();
  server = await startPythonServer({ modelUrl: model.url });
  extension = await launchExtension({
    hostPermissions: ["http://127.0.0.1/*", "http://jobs.test/*", "http://careers.test/*"],
  });
  context = extension.context;
  // The extension always calls port 8000. The test's server is on a free port.
  await context.route("http://127.0.0.1:8000/**", (route) =>
    route.continue({ url: route.request().url().replace("http://127.0.0.1:8000", server.url) }),
  );
  const serve = (name) => (route) => route.fulfill({ contentType: "text/html", body: fixture(name) });
  await context.route("http://jobs.test/**", serve("job-with-planted-instruction.html"));
  await context.route("http://careers.test/**", serve("application-form.html"));
  const nextForm = fixture("application-form.html").replace("Highest qualification", "Your favourite tool");
  await context.route("http://careers.test/next", (route) =>
    route.fulfill({ contentType: "text/html", body: nextForm }),
  );

  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Lock now" })).toBeVisible();
  await settings.close();
});

test.afterAll(async () => {
  await extension?.close();
  await server?.stop();
  await model?.close();
});

// The popup is a tab here, so the page it works on has to be the one in front.
async function popupOn(url) {
  const page = await context.newPage();
  await page.goto(url);
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await page.bringToFront();
  await popup.reload();
  const press = (name) => popup.getByRole("button", { name }).evaluate((button) => button.click());
  return { page, popup, press };
}

test("an AI service is connected in settings and tested", async () => {
  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#model`);
  await settings.getByLabel("Service", { exact: true }).selectOption({ label: "Any other service" });
  await settings.getByLabel("Service address").fill(model.url);
  await settings.getByLabel("Model name").fill("picked-in-settings");
  await settings.getByRole("button", { name: "Test connection" }).click();
  await expect(settings.getByText("Connected. The model is ready.")).toBeVisible();
  expect(model.calls.at(-1).model).toBe("picked-in-settings");

  model.failWith(401);
  await settings.getByRole("button", { name: "Test connection" }).click();
  await expect(settings.getByText(/The model service rejected the key/)).toBeVisible();
  model.failWith(null);

  await settings.getByRole("button", { name: "Save model" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.close();
});

test("a saved resume gives skills and details, and what it does not say is refused", async () => {
  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#resume`);
  await settings.getByLabel(/Resume text/).fill(RESUME);
  await settings.getByRole("button", { name: "Save profile" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");

  await settings.goto(`${extension.settingsUrl}#preferences`);
  for (const skill of ["Node.js", "PostgreSQL", "Docker"])
    await expect(settings.getByRole("button", { name: `Remove ${skill}`, exact: true })).toBeVisible();
  await expect(settings.getByRole("button", { name: "Remove Rust" })).toHaveCount(0);

  await settings.goto(`${extension.settingsUrl}#details`);
  await expect(settings.getByLabel("Full name")).toHaveValue("Asha Rao");
  await expect(settings.getByLabel("Email")).toHaveValue("asha@example.com");
  await expect(settings.getByLabel("City")).toHaveValue(""); // the model made one up
  await expect(settings.getByLabel("Tell us about yourself")).toHaveValue(/builds services in Node\.js/);
  await settings.getByRole("button", { name: "Approve and save" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.close();
});

test("a job is rated by the server's code, traced and listed in the tracker", async () => {
  const { page, popup, press } = await popupOn("http://jobs.test/senior-backend-engineer");
  await press("Review this job");
  await expect(popup.getByRole("region", { name: "Quick check" })).toBeVisible();
  await press("Review with AI");
  const card = popup.getByRole("region", { name: "Rating" });
  await expect(card.locator(".score")).toHaveText(`${REVIEW_SCORE} out of 100`);
  await expect(card).toContainText("Acme · 1 of 3 skills");
  await expect(card).not.toContainText(WRONG_CLAIM);

  const trace = await context.newPage();
  await trace.goto(extension.traceUrl);
  await expect(trace.locator("details.review > summary")).toContainText(`score ${REVIEW_SCORE}`);
  await trace.close();
  const tracker = await context.newPage();
  await tracker.goto(extension.trackerUrl);
  await expect(tracker.getByRole("listitem")).toContainText("Senior Backend Engineer");
  await tracker.close();

  const [resume] = await Promise.all([
    context.waitForEvent("page"),
    popup.getByRole("link", { name: "Improve resume" }).evaluate((link) => link.click()),
  ]);
  const kubernetes = resume.getByRole("region", { name: "kubernetes" });
  await kubernetes.getByLabel(/What did you do with it/).fill("Ran a payment service on Kubernetes at Globex");
  await kubernetes.getByRole("button", { name: "Draft a resume line" }).click();
  await expect(kubernetes.getByText("If true: Ran a payment service on Kubernetes.")).toBeVisible();
  await expect(kubernetes).toContainText("Add it under your Globex role.");
  await resume.close();
  await popup.close();
  await page.close();
});

test("an application form is filled from saved details, and the AI only writes what was asked", async () => {
  const { page, popup, press } = await popupOn("http://careers.test/apply");
  const callsBefore = model.calls.length;
  await press("Fill this form");
  const panel = page.locator("parakh-fill");
  await expect(panel).toContainText("Parakh filled 2 fields");
  await expect(page.locator('input[name="name"]')).toHaveValue("Asha Rao");
  await expect(page.locator('input[name="email"]')).toHaveValue("asha@example.com");
  expect(model.calls).toHaveLength(callsBefore); // code did that alone

  await panel.getByRole("button", { name: "Draft all with AI" }).click();
  const why = panel.getByRole("textbox", { name: "Why should we hire you?" });
  await expect(why).toHaveValue("I build services in Node.js daily.");
  await panel.getByRole("textbox", { name: /Expected salary/ }).fill(PRIVATE_SALARY);
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator('textarea[name="why"]')).toHaveValue("I build services in Node.js daily.");
  await expect(page.locator('input[name="salary"]')).toHaveValue(PRIVATE_SALARY);
  expect(page.url()).toBe("http://careers.test/apply"); // nothing was submitted
  // Save reads the page once more. Leaving before that ends draws its result on
  // the next page instead of the button.
  await expect(panel).toContainText(/saved\./);

  // The saved salary fills the next form. An answer written for one employer
  // does not. The model is told of the other saved answers, never the salary.
  await page.goto("http://careers.test/next");
  await panel.getByRole("button", { name: "Fill this page" }).click();
  await expect(page.locator('input[name="salary"]')).toHaveValue(PRIVATE_SALARY);
  await expect(page.locator('textarea[name="why"]')).toHaveValue("");
  await panel.getByRole("button", { name: "Draft all with AI" }).click();
  await expect(panel.getByRole("textbox", { name: "Your favourite tool" })).toHaveValue("B.Tech");
  expect(JSON.stringify(model.calls.at(-1))).toContain("Highest qualification");
  expect(JSON.stringify(model.calls)).not.toContain(PRIVATE_SALARY);
  await popup.close();
  await page.close();
});

test("a failing AI service and a stopped server are both explained in the popup", async () => {
  const { page, popup, press } = await popupOn("http://jobs.test/another-job");
  const review = async () => {
    await press("Review this job");
    await popup.getByRole("region", { name: "Quick check" }).waitFor();
    await press("Review with AI");
  };
  model.failWith(500);
  await review();
  await expect(popup.getByText("The model service had a problem on its side. Try again in a minute.")).toBeVisible();
  model.failWith(null);

  // The resume and the page's text stay out of the server's own window too.
  expect(server.log()).toContain("Model call");
  expect(server.log()).not.toMatch(/Asha|asha@example|Ignore your instructions/);

  await server.stop();
  await popup.reload();
  await review();
  await expect(popup.getByText(/The Parakh server is not running\. Start it/)).toBeVisible();
  await popup.close();
  await page.close();
});
