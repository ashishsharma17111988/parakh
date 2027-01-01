// Filling an application form the way a person does it: the popup first, then
// the button left on the page. The server is played by a stub.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { launchExtension } from "../helpers/launch-extension.js";

const FORM_URL = "http://careers.test/apply";
const pages = { "/thanks": "<h1>Thank you for applying!</h1>" };
const signUp = `<form><label>Email address <input type="text" name="email"></label>
  <label>Password <input type="password"></label><label>Verify password <input type="password"></label>
  <label><input type="checkbox"> I agree</label><button>Create account</button></form>`;
pages["/register"] = signUp;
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
    // A page filled again asks only what is still empty, so a box may be missing.
    const id = (label) => body.fields.find((field) => field.label.startsWith(label))?.id;
    const why = id("Why should");
    const degree = id("Highest qualification");
    if (body.useAi) {
      const wanted = body.fields.map((field) => field.id);
      const answers = { [why]: "I have built these services before.", [degree]: "B.Tech" };
      const plan = wanted.map((one) => ({ id: one, value: answers[one], by: "draft" }));
      return route.fulfill({ json: { plan, left: [], askable: [], asked: wanted, note: null } });
    }
    // Code on the server types what the person saved. The stub does it for the salary.
    const salary = body.answers["Expected salary"];
    const plan = [{ id: id("Full name"), value: "Asha Rao", by: "code" }].filter(() =>
      body.fields.some((field) => field.label === "Full name"),
    );
    if (salary && id("Expected salary")) plan.push({ id: id("Expected salary"), value: salary, by: "code" });
    const askable = body.fields.filter((field) => [why, degree].includes(field.id)).map((field) => field.id);
    const left = body.fields.map((field) => field.id).filter((one) => !plan.some((item) => item.id === one));
    await route.fulfill({ json: { plan, left, askable, asked: [], note: null } });
  });
  await context.route("http://careers.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: pages[new URL(route.request().url()).pathname] ?? form }),
  );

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

test("the website cannot look inside the box", async () => {
  const sealed = await launchExtension({ hostPermissions: ["http://careers.test/*"], sealed: true });
  try {
    await sealed.context.route("http://careers.test/**", (route) =>
      route.fulfill({ contentType: "text/html", body: form }),
    );
    const site = await sealed.context.newPage();
    await site.goto(FORM_URL);
    const extensionPage = await sealed.context.newPage();
    await extensionPage.goto(sealed.popupUrl);
    await extensionPage.evaluate(async () => {
      const { showFillPanel } = await import("../ports/fill-panel.js");
      const [{ id: tabId }] = await chrome.tabs.query({ url: "http://careers.test/*" });
      const values = [{ label: "Full name", value: "Asha Rao" }];
      // Twice, because the second draw has to find the inside of the first.
      for (let draw = 0; draw < 2; draw += 1)
        await chrome.scripting.executeScript({
          target: { tabId },
          func: showFillPanel,
          args: [{ mode: "done", values, open: [] }],
        });
    });
    await expect(site.locator("parakh-fill")).toHaveCount(1);
    const seen = await site.evaluate(() => {
      const box = document.querySelector("parakh-fill");
      return { inside: box.shadowRoot, kept: Object.keys(box), height: box.getBoundingClientRect().height > 50 };
    });
    expect(seen).toEqual({ inside: null, kept: [], height: true });
  } finally {
    await sealed.close();
  }
});

test("fills from the popup, leaves a button for the next page and never submits", async () => {
  const site = await context.newPage();
  await site.goto(FORM_URL);
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await site.bringToFront(); // the popup runs in a tab here, so the form must be in front
  await popup.reload();
  await expect(popup.getByText(/Only you can do:/)).toBeVisible();
  await expect(popup.locator("#fill-form")).toHaveClass("primary");
  await expect(popup.getByRole("button", { name: "Review this job" })).toHaveClass("secondary");
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/popup-form.png` });
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/apply.png` });
  await popup.getByRole("button", { name: "Fill this form" }).evaluate((button) => button.click());

  const panel = site.locator("parakh-fill");
  await expect(panel).toContainText("Parakh filled 1 field");
  await expect(panel.getByText("Asha Rao")).toBeHidden(); // closed until asked
  await panel.getByText("Filled answers (1)").click();
  await expect(panel.getByText("Asha Rao")).toBeVisible();
  await expect(panel).toContainText("Only you can do: Resume");
  await expect(panel.getByLabel("I agree to the terms")).not.toBeChecked();
  await expect(site.locator('input[name="name"]')).toHaveValue("Asha Rao");
  await expect(panel.getByLabel(/Password/)).toHaveCount(0);
  expect(asked.map((body) => body.useAi)).toEqual([false]); // no AI without being asked
  // The page's questions went to the server, and nothing typed in it.
  expect(JSON.stringify(asked[0])).not.toMatch(/98000|secret-token/);
  // Salary and choices get no pencil.
  await expect(panel.getByRole("button", { name: /^Draft with AI/ })).toHaveCount(2);
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/filled.png` });

  // The box can be dragged out of the way by its header.
  const bar = await panel.locator(".brand").boundingBox();
  await site.mouse.move(bar.x + 90, bar.y + 20);
  await site.mouse.down();
  await site.mouse.move(120, 80, { steps: 5 });
  await site.mouse.up();
  const moved = await panel.locator(".brand").boundingBox();
  expect(moved.x).toBeLessThan(bar.x - 100);
  await panel.locator(".brand").press("ArrowLeft");
  await expect.poll(async () => (await panel.locator(".brand").boundingBox()).x).toBeLessThan(moved.x);

  // A script on the page cannot press a button for the person.
  const all = panel.getByRole("button", { name: "Draft all with AI" });
  await all.evaluate((button) => button.click());
  await site.waitForTimeout(300);
  expect(asked).toHaveLength(1);

  // Drafts land in the panel for reading, not in the page. What was typed frames them.
  const why = panel.getByRole("textbox", { name: "Why should we hire you?" });
  await expect(why).toHaveAttribute("placeholder", /^Write a few points of your own/);
  await why.fill("led 10 people");
  await all.click();
  await expect(why).toHaveValue("I have built these services before.");
  expect(asked[1].fields.map(({ points }) => points).filter(Boolean)).toEqual(["led 10 people"]);
  const notice = panel.getByText("AI generated from your resume, profile and points.");
  await expect(notice).toBeVisible();
  if (process.env.PARAKH_SHOTS)
    await why.locator("../..").screenshot({ path: `${process.env.PARAKH_SHOTS}/drafted.png` });
  const back = why.locator("..").getByRole("button", { name: "Back to what you wrote" });
  await back.click();
  await expect(why).toHaveValue("led 10 people");
  await expect(notice).toBeHidden();
  await expect(back).toHaveCount(0);
  await expect(site.locator('textarea[name="why"]')).toHaveValue("");
  expect(asked).toHaveLength(2); // one call for all of them
  await why.fill("I built these services at Globex.");
  await panel.getByRole("textbox", { name: /Expected salary/ }).fill("24 LPA");
  await panel.getByLabel(/Do you need visa sponsorship/).selectOption("No");
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/answers.png` });
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByRole("status").filter({ hasText: "answers saved" })).toContainText(
    "4 answers saved. 3 questions still open.",
  );
  await expect(site.locator('textarea[name="why"]')).toHaveValue("I built these services at Globex.");
  await expect(site.locator('input[name="salary"]')).toHaveValue("24 LPA");
  await expect(site.locator('input[value="n"]')).toBeChecked();
  expect(site.url()).toBe(FORM_URL); // nothing was submitted

  // A filled answer can be asked again. The page keeps it until Save.
  await panel.getByText(/^Filled answers/).click();
  const change = (question) => panel.locator(".row").filter({ hasText: question }).getByRole("button").click();
  await change("Expected salary");
  const salary = panel.getByRole("textbox", { name: /Expected salary/ });
  await expect(salary).toBeFocused();
  await expect(panel.getByText("Was: 24 LPA")).toBeVisible();
  await expect(site.locator('input[name="salary"]')).toHaveValue("24 LPA");
  await salary.fill("30 LPA");
  await change("visa sponsorship");
  await panel.getByLabel(/Do you need visa sponsorship/).selectOption("Yes");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(site.locator('input[name="salary"]')).toHaveValue("30 LPA");
  await expect(site.locator('input[value="y"]')).toBeChecked();
  // Changed back, for what follows.
  await expect(panel).toContainText("answers saved");
  await panel.getByText(/^Filled answers/).click();
  await change("Expected salary");
  await salary.fill("24 LPA");
  await change("visa sponsorship");
  await panel.getByLabel(/Do you need visa sponsorship/).selectOption("No");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(site.locator('input[name="salary"]')).toHaveValue("24 LPA");
  await expect(site.locator('input[value="n"]')).toBeChecked();

  // The next form gets what was saved, with no AI.
  await site.goto(`${FORM_URL}?again`);
  // And the box is where it was left.
  await expect
    .poll(async () => (await panel.locator(".box, .pill").boundingBox())?.x ?? Infinity)
    .toBeLessThan(bar.x - 100);
  // The icon folds the small button away too.
  const anchor = panel.getByRole("button", { name: "Show or hide the Parakh box" });
  await anchor.click();
  await expect(panel.locator(".pill")).toBeHidden();
  await anchor.click();
  await panel.getByRole("button", { name: "Fill this page" }).click();
  await expect(panel).toContainText("Parakh filled 2 fields");
  await expect(panel.getByRole("button", { name: "Draft all with AI" })).toBeVisible();
  await expect(site.locator('input[name="salary"]')).toHaveValue("24 LPA");
  expect(asked.filter((body) => body.useAi)).toHaveLength(1);

  // A page with a comment box and no form to fill: the button stays away.
  await context.route("http://careers.test/comment", (route) =>
    route.fulfill({ contentType: "text/html", body: `<label>Add a comment <textarea></textarea></label>` }),
  );
  await site.goto("http://careers.test/comment");
  await site.waitForTimeout(2500); // past the second look for a late form
  await expect(site.getByRole("button", { name: "Fill this page" })).toHaveCount(0);
  await site.goto(FORM_URL);

  // And it can be read and removed in settings.
  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#answers`);
  await expect(settings.getByRole("textbox", { name: "Expected salary" })).toHaveValue("24 LPA");
  await settings.getByRole("textbox", { name: "Expected salary" }).fill("26 LPA");
  await settings.getByRole("button", { name: "Delete the answer to Do you need visa sponsorship?" }).click();
  await settings.getByRole("button", { name: "Save answers" }).click();
  await expect(settings.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await settings.goto(`${extension.settingsUrl}#answers`);
  await expect(settings.getByRole("textbox", { name: "Expected salary" })).toHaveValue("26 LPA");
  await expect(settings.getByLabel(/visa sponsorship/)).toHaveCount(0);
  await settings.close();

  await site.goto(FORM_URL);
  await panel.getByRole("button", { name: "Fill this page" }).click();
  await expect(panel).toContainText("Parakh filled");
  // Minimized, only the icon is left, and what was typed comes back with it.
  const box = panel.locator(".box");
  const typed = panel.getByRole("textbox", { name: "Why should we hire you?" });
  await typed.fill("Half an answer");
  await panel.getByRole("button", { name: "Minimize" }).click();
  await expect(box).toBeHidden();
  await panel.getByRole("button", { name: "Show or hide the Parakh box" }).click();
  await expect(typed).toHaveValue("Half an answer");

  // The other button opens Parakh in a tab of its own, linked to this form's tab.
  const [view] = await Promise.all([
    context.waitForEvent("page"),
    panel.getByRole("button", { name: "Open in a new tab" }).click(),
  ]);
  await expect(view).toHaveURL(/popup\/tab\.html\?tab=\d+$/);
  await expect(view.getByRole("button", { name: "Fill this form" })).toBeVisible();
  await view.close();
  await expect(box).toBeHidden();
  await site.bringToFront();
  await panel.getByRole("button", { name: "Show or hide the Parakh box" }).click();

  await panel.getByRole("button", { name: "Remove the Parakh button" }).click();
  await expect(panel).toHaveCount(0);
  await site.reload();
  await site.waitForTimeout(500);
  await expect(panel).toHaveCount(0);
  await site.close();
});

test("a create-account page gets only the saved email", async () => {
  const settings = await context.newPage();
  await settings.goto(extension.popupUrl);
  await settings.evaluate(async () => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    await createProtectedStorage(chrome).storage.set("details", {
      details: { email: "asha@example.com" },
      answers: {},
    });
  });
  await settings.close();
  const sentBefore = asked.length;

  const site = await context.newPage();
  await site.goto("http://careers.test/register");
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await site.bringToFront();
  await popup.reload();
  await expect(popup.locator("#fill-form")).toHaveText("Fill my email");
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/signup.png` });
  await popup.getByRole("button", { name: "Fill my email" }).evaluate((button) => button.click());

  await expect(site.locator('input[name="email"]')).toHaveValue("asha@example.com");
  await expect(site.locator("parakh-fill")).toContainText("Only you can do: Password");
  await expect(site.locator("parakh-fill").getByLabel("I agree")).not.toBeChecked();
  for (const password of await site.locator('input[type="password"]').all()) await expect(password).toHaveValue("");
  await expect(site.locator('form input[type="checkbox"]')).not.toBeChecked();
  expect(site.url()).toBe("http://careers.test/register");
  expect(asked).toHaveLength(sentBefore); // no server, so no AI
  // Their own tick in the panel, then Save, is what ticks the box.
  const panel = site.locator("parakh-fill");
  await panel.getByLabel("I agree").check();
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(site.locator('form input[type="checkbox"]')).toBeChecked();
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/signup-filled.png` });
  await site.close();
});

test("a confirmation page marks the job applied, and otherwise the popup asks", async () => {
  const protectedStorage = await context.newPage();
  await protectedStorage.goto(extension.popupUrl);
  const jobs = [
    { id: "j1", title: "Backend Engineer", company: "Acme", status: "applying", score: 80, savedAt: "2026-01-02" },
    { id: "j2", title: "Data Engineer", company: "Globex", status: "applying", score: 60, savedAt: "2026-01-01" },
  ];
  await protectedStorage.evaluate(async (list) => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    await createProtectedStorage(chrome).storage.set("applications", list);
  }, jobs);
  await protectedStorage.close();
  const statusOf = async () => {
    const tracker = await context.newPage();
    await tracker.goto(extension.trackerUrl);
    const row = tracker.getByRole("listitem").filter({ hasText: "Backend Engineer" });
    const status = await row.locator("p.tag").textContent();
    await tracker.close();
    return status;
  };

  const site = await context.newPage();
  await site.goto(FORM_URL);
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 600 });
  await popup.goto(extension.popupUrl);
  await site.bringToFront();
  await popup.reload();
  const count = popup.getByRole("button", { name: "Did you finish applying? 2" });
  await expect(count).toBeVisible();
  await expect(popup.getByRole("dialog")).toBeHidden();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/count.png` });
  await count.evaluate((button) => button.click());
  await expect(popup.getByRole("dialog")).toBeFocused();
  // Every applying job is listed, and each is answered on its own.
  await expect(popup.getByText("Backend Engineer at Acme")).toBeVisible();
  await expect(popup.getByText("Data Engineer at Globex")).toBeVisible();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/finished.png` });
  await popup.getByRole("button", { name: "Not yet: Data Engineer at Globex" }).evaluate((button) => button.click());
  await expect(popup.getByText("Data Engineer at Globex")).toHaveCount(0);
  await popup.getByRole("button", { name: "Close" }).evaluate((button) => button.click());
  await expect(popup.getByRole("button", { name: "Did you finish applying? 1" })).toBeVisible();
  await popup.getByRole("button", { name: "Fill this form" }).evaluate((button) => button.click());
  const panel = site.locator("parakh-fill");
  await expect(panel).toContainText("Parakh filled");

  await site.goto("http://careers.test/thanks");
  await expect(panel).toContainText("Marked as Applied");
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/applied.png` });
  expect(await statusOf()).toBe("Applied");
  await site.bringToFront();
  await panel.getByRole("button", { name: "Undo" }).click();
  await expect(panel).toHaveCount(0);
  expect(await statusOf()).toBe("Applying");
  await site.close();

  // The tracker asks the same, and Not yet keeps the job as it is.
  const tracker = await context.newPage();
  await tracker.goto(extension.trackerUrl);
  const row = tracker.getByRole("listitem").filter({ hasText: "Backend Engineer" });
  const question = row.getByText("Did you finish applying?");
  await expect(question).toBeVisible();
  if (process.env.PARAKH_SHOTS) await tracker.screenshot({ path: `${process.env.PARAKH_SHOTS}/tracker-ask.png` });
  await tracker.getByRole("button", { name: "Not yet: Backend Engineer" }).click();
  await expect(question).toHaveCount(0);
  await expect(row.locator("p.tag")).toHaveText("Applying");
  await tracker.reload();
  await tracker.getByRole("button", { name: "Yes, applied: Backend Engineer" }).click();
  await expect(row.locator("p.tag")).toHaveText("Applied");
  await expect(question).toHaveCount(0);
  await tracker.close();
});

test("the uploaded resume file is attached, and can be removed again", async () => {
  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#resume`);
  // A real resume file runs to hundreds of kilobytes, which the vault must cope with.
  const content = `Asha Rao, backend engineer.${"\n".repeat(400_000)}`;
  const file = { name: "asha-cv.txt", mimeType: "text/plain", buffer: Buffer.from(content) };
  await settings.locator("#resume-file").setInputFiles(file);
  await expect(settings.getByText("asha-cv.txt is kept, encrypted")).toBeVisible();
  if (process.env.PARAKH_SHOTS) await settings.screenshot({ path: `${process.env.PARAKH_SHOTS}/kept.png` });

  const site = await context.newPage();
  await site.goto(FORM_URL);
  const popup = await context.newPage();
  await popup.goto(extension.popupUrl);
  await site.bringToFront();
  await popup.reload();
  await popup.getByRole("button", { name: "Fill this form" }).evaluate((button) => button.click());
  const panel = site.locator("parakh-fill");
  await panel.getByText(/Filled answers/).click();
  await expect(panel.getByText("asha-cv.txt")).toBeVisible();
  const attached = await site
    .locator('input[type="file"]')
    .evaluate(async (box) => [box.files[0].name, await box.files[0].text()]);
  expect(attached).toEqual(["asha-cv.txt", content]);
  expect(JSON.stringify(asked.at(-1))).not.toContain("asha-cv");
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/attached.png` });

  await settings.getByRole("button", { name: "Remove file" }).click();
  await expect(settings.getByText("asha-cv.txt is kept")).toBeHidden();
  await Promise.all([site.close(), popup.close(), settings.close()]);
});

test("each college's degree is saved under it and filled into its own block", async () => {
  const block = (school) => `<fieldset><label>School or University <input value="${school}"></label>
    <label>Degree <select required><option value="0">Please Select</option>
      <option value="m">Master of Science</option><option value="b">Bachelor of Technology</option></select></label></fieldset>`;
  pages["/education"] = block("State College") + block("City Institute");
  const site = await context.newPage();
  await site.goto("http://careers.test/education");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  const fill = () =>
    settings.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "http://careers.test/education" });
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.runtime.sendMessage({ action: "form", step: "fill" });
    });
  await fill();
  const panel = site.locator("parakh-fill");
  await expect(panel.locator(".group")).toHaveText(["State College", "City Institute"]);
  const degrees = panel.getByLabel("Degree");
  await degrees.first().selectOption("Master of Science");
  await degrees.last().selectOption("Bachelor of Technology");
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/colleges.png` });
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByText("2 answers saved.")).toBeVisible();

  await site.reload();
  await fill();
  await expect(site.getByLabel("Degree").first()).toHaveValue("m");
  await expect(site.getByLabel("Degree").last()).toHaveValue("b");
  await site.close();
  await settings.close();
});

test("a consent box is ticked only when the person ticks it and saves", async () => {
  pages["/consent"] = `<label>Full name <input value="Asha"></label><label>Email <input value="a@b.co"></label>
    <label><input type="checkbox" required> I accept the privacy policy</label>
    <label><input type="checkbox"> I have a preferred name</label>`;
  const site = await context.newPage();
  await site.goto("http://careers.test/consent");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/consent" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  const panel = site.locator("parakh-fill");
  const mine = panel.getByLabel("I accept the privacy policy");
  await expect(panel).toContainText("For you to agree to (1)");
  await expect(panel).toContainText("Tick if it applies (1)");
  const consent = site.getByRole("checkbox", { name: "I accept the privacy policy" }).first();
  await expect(consent).not.toBeChecked();
  await mine.check();
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByRole("status").filter({ hasText: "filled." })).toBeVisible();
  await expect(consent).toBeChecked();
  await expect(site.locator("body > label > input[type='checkbox']").last()).not.toBeChecked();
  await site.close();
  await settings.close();
});

test("the college Parakh chose for an empty block can be swapped", async () => {
  const block = `<fieldset><label>School or University <input></label>
    <label>Degree <select><option value="">Please Select</option><option value="m">Master of Science</option>
      <option value="b">Bachelor of Technology</option></select></label>
    <label>Overall result (GPA) <input></label></fieldset>`;
  pages["/swap"] = block + block;
  const site = await context.newPage();
  await site.goto("http://careers.test/swap");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const { createProtectedStorage } = await import(chrome.runtime.getURL("vault/compose.js"));
    await createProtectedStorage(chrome).storage.set("details", {
      details: {},
      answers: {},
      education: [
        { school: "Lake University", degree: "Master of Science", to: "2015", gpa: "9" },
        { school: "Hill College", degree: "Bachelor of Technology", to: "2012" },
      ],
    });
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/swap" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  const panel = site.locator("parakh-fill");
  // The page's own boxes: the panel has boxes with the same labels.
  const onPage = (name) => site.locator("fieldset").getByLabel(name);
  const schools = onPage("School or University");
  await expect(schools.first()).toHaveValue("Lake University");
  const pickers = panel.getByLabel("College picked for this block");
  await expect(pickers).toHaveCount(2);
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/picker.png` });
  // A real key press: the box ignores a change the page could make itself.
  await pickers.first().press("ArrowDown");
  await expect(schools.first()).toHaveValue("Hill College");
  await expect(schools.last()).toHaveValue("Lake University");
  await expect(onPage("Degree").first()).toHaveValue("b");
  await expect(onPage("Degree").last()).toHaveValue("m");
  // Hill College has no GPA, so the one Parakh typed there goes and is asked.
  await expect(onPage("Overall result (GPA)").first()).toHaveValue("");
  await expect(onPage("Overall result (GPA)").last()).toHaveValue("9");
  await expect(panel.locator(".group")).toHaveText(["Hill College", "Lake University"]);
  await expect(panel.getByLabel("Overall result (GPA)")).toHaveCount(1);
  await site.close();
  await settings.close();
});

test("each job is filled from its saved entry, with its own tick box to agree", async () => {
  const block = `<fieldset><label>Job Title <input></label><label>Company <input></label>
    <label>Location <input></label><label><input type="checkbox" name="currentlyWorkHere"> I currently work here</label>
    <label>From <input></label><label>Role Description <textarea></textarea></label></fieldset>`;
  pages["/jobs"] = block + block;
  const site = await context.newPage();
  await site.goto("http://careers.test/jobs");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const { createProtectedStorage } = await import(chrome.runtime.getURL("vault/compose.js"));
    await createProtectedStorage(chrome).storage.set("details", {
      details: {},
      answers: {},
      experience: [
        { company: "Northwind Labs", title: "Senior Engineer", from: "03/2021", to: "Present", description: "Builds." },
        { company: "Contoso", title: "Engineer", location: "Pune", from: "06/2018", to: "02/2021" },
      ],
    });
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/jobs" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  const panel = site.locator("parakh-fill");
  const onPage = (name) => site.locator("fieldset").getByLabel(name);
  await expect(onPage("Company").first()).toHaveValue("Northwind Labs");
  await expect(onPage("Job Title").last()).toHaveValue("Engineer");
  // What follows the tick box belongs to the job too.
  await expect(onPage("From").first()).toHaveValue("03/2021");
  await expect(onPage("From").last()).toHaveValue("06/2018");
  await expect(onPage("Role Description").first()).toHaveValue("Builds.");
  await expect(panel.locator(".group")).toHaveText(["Northwind Labs", "Contoso"]);
  await expect(panel.getByLabel("Company picked for this block")).toHaveCount(2);
  await expect(onPage("I currently work here").first()).not.toBeChecked();
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/jobs.png` });
  await panel.getByLabel("I currently work here").first().check();
  await panel.getByLabel("Location").fill("Remote");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByRole("status").filter({ hasText: "saved." })).toBeVisible();
  await expect(onPage("I currently work here").first()).toBeChecked();
  await expect(onPage("I currently work here").last()).not.toBeChecked();
  await expect(onPage("Location").first()).toHaveValue("Remote");
  await site.close();
  await settings.close();
});

test("Fill this form keeps what was picked in the box, and Save fills the rest", async () => {
  pages["/pick"] = `<fieldset><label>School or University <input value="State College"></label>
    <label>Degree <select required><option value="0">Please Select</option>
      <option value="m">Master of Science</option></select></label></fieldset>
    <label>Full name <input></label><label>Why should we hire you? <textarea></textarea></label>
    <label>Highest qualification <input></label>`;
  const site = await context.newPage();
  await site.goto("http://careers.test/pick");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/pick" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  const panel = site.locator("parakh-fill");
  await panel.getByLabel("Degree").selectOption("Master of Science");
  await panel.getByRole("button", { name: "Fill this form" }).click();
  await expect(site.locator("fieldset select")).toHaveValue("m");
  await expect(panel.getByText("1 answer saved.")).toBeVisible();
  await expect(panel.getByText("Filled answers")).toBeVisible();
  await site.close();
  await settings.close();
});

test("the box comes out of the Parakh icon, folds into it and moves with it", async () => {
  pages["/attached"] =
    `<label>Full name <input></label><label>Email <input></label><label>Why should we hire you? <textarea></textarea></label>
    <label>Highest qualification <input></label><label>Expected salary <input></label>`;
  const site = await context.newPage();
  await site.setViewportSize({ width: 1000, height: 700 });
  await site.goto("http://careers.test/attached");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    await chrome.storage.local.remove("floatingSpot");
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/attached" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  const panel = site.locator("parakh-fill");
  const box = panel.locator(".box");
  const icon = panel.getByRole("button", { name: "Show or hide the Parakh box" });
  await expect(panel.getByRole("button", { name: "Save", exact: true })).toBeVisible(); // drawn for good
  const attached = async () => {
    const [b, i] = [await box.boundingBox(), await icon.boundingBox()];
    const gap = Math.max(i.y - (b.y + b.height), b.y - (i.y + i.height));
    return { gap, above: b.y < i.y };
  };
  await expect.poll(async () => (await attached()).gap).toBeLessThanOrEqual(13);
  expect((await attached()).above).toBe(true);
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/attached-box.png` });

  await icon.click();
  await expect(box).toBeHidden();
  await icon.click();
  await expect(box).toBeVisible();

  // Dragged to the top left, the box opens below the icon.
  const at = await icon.boundingBox();
  await site.mouse.move(at.x + 24, at.y + 24);
  await site.mouse.down();
  await site.mouse.move(40, 40, { steps: 5 });
  await site.mouse.up();
  await expect.poll(async () => (await attached()).above).toBe(false);
  await expect.poll(async () => (await attached()).gap).toBeLessThanOrEqual(13);
  await expect(box).toBeVisible(); // the end of a drag folds nothing
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/attached-top.png` });
  await settings.evaluate(() => chrome.storage.local.remove("floatingSpot"));
  await site.close();
  await settings.close();
});

test("the Fill box works over a pop-up window, and reads only its questions", async () => {
  pages["/popup-form"] = `<label>Search <input></label>
    <dialog><label>Full name <input></label><label>Email <input></label><label>Phone <input></label>
    <label>Why should we hire you? <textarea></textarea></label><label>Highest qualification <input></label>
    <label>Expected salary <input></label></dialog>
    <script>document.querySelector("dialog").showModal()</script>`;
  const site = await context.newPage();
  await site.goto("http://careers.test/popup-form");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/popup-form" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  const panel = site.locator("dialog parakh-fill");
  await expect(panel.getByRole("textbox", { name: "Email" })).toBeVisible();
  await expect(panel.getByRole("textbox", { name: "Search" })).toHaveCount(0);
  // Outside the pop-up nothing can be clicked, so a press here proves it is inside.
  await panel.getByRole("textbox", { name: "Email" }).fill("asha@example.com");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(site.locator("dialog > label > input").nth(1)).toHaveValue("asha@example.com");
  // It goes back to the page when the pop-up closes, or is taken away.
  await site.evaluate(() => document.querySelector("dialog").close());
  await expect(site.locator("html > parakh-fill")).toBeVisible();
  await site.evaluate(() => document.querySelector("dialog").showModal());
  await expect(panel).toBeVisible();
  await site.evaluate(() => document.querySelector("dialog").remove());
  await expect(site.locator("html > parakh-fill")).toBeVisible();
  await site.close();
  await settings.close();
});

test("a city box in the Fill box suggests cities, without asking the server", async () => {
  pages["/city"] = `<label>Email <input value="a@b.co"></label><label>Location <input></label>
    <label>Home town <input></label>`;
  const site = await context.newPage();
  await site.goto("http://careers.test/city");
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://careers.test/city" });
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.runtime.sendMessage({ action: "form", step: "fill" });
  });
  await site.bringToFront();
  const panel = site.locator("parakh-fill");
  const location = panel.getByRole("combobox", { name: "Location" });
  await expect(location).toBeVisible(); // the page has been read and planned
  const requests = asked.length;
  await location.pressSequentially("Guru");
  const gurugram = panel.getByRole("option", { name: "Gurugram Haryana, India" });
  await expect(gurugram).toHaveAttribute("aria-selected", "true");
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/city.png` });
  await gurugram.click();
  await expect(location).toHaveValue("Gurugram");
  await expect(gurugram).toBeHidden();

  // The keyboard does the same, and Escape leaves what was typed.
  const town = panel.getByRole("combobox", { name: "Home town" });
  await town.pressSequentially("Banga");
  await expect(panel.getByRole("option").first()).toBeVisible();
  await town.press("Escape");
  await expect(panel.getByRole("option")).toHaveCount(0);
  await expect(town).toHaveValue("Banga");
  await town.press("l");
  await expect(panel.getByRole("option").first()).toBeVisible();
  await town.press("Enter");
  await expect(town).toHaveValue("Bengaluru");
  expect(asked).toHaveLength(requests);

  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(site.locator("body > label > input").nth(1)).toHaveValue("Gurugram");
  await site.close();
  await settings.close();
});

test("a redraw of the box waits for a drag to end, so the drag is not lost", async () => {
  const site = await context.newPage();
  await site.goto(`${FORM_URL}?drag`);
  const extensionPage = await context.newPage();
  await extensionPage.goto(extension.settingsUrl);
  const draw = (shown) =>
    extensionPage.evaluate(
      async ({ url, mode }) => {
        const { showFillPanel } = await import("../ports/fill-panel.js");
        const [tab] = await chrome.tabs.query({ url });
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: showFillPanel, args: [{ mode }] });
      },
      { url: `${FORM_URL}?drag`, mode: shown },
    );
  await draw("error");
  await site.bringToFront();
  const bar = site.locator("parakh-fill .brand");
  const from = await bar.boundingBox();
  await site.mouse.move(from.x + 90, from.y + 20);
  await site.mouse.down();
  await site.mouse.move(from.x + 40, from.y - 20, { steps: 3 });

  await draw("applied");
  await site.bringToFront();
  await expect(site.locator("parakh-fill")).not.toContainText("Marked as Applied");

  await site.mouse.move(from.x - 110, from.y - 80, { steps: 3 });
  await site.mouse.up();
  await expect(site.locator("parakh-fill")).toContainText("Marked as Applied");
  expect((await bar.boundingBox()).x).toBeLessThan(from.x - 100);
  await extensionPage.close();
  await site.close();
});

test("adds a set of boxes for each saved job and dates them, without sending the form", async () => {
  pages["/history"] =
    `<h3>Work Experience</h3><form id="jobs"></form><h3>Languages</h3><button type="button">Add</button>
    <label>Full name <input name="name"></label><label>Email <input name="email"></label>
    <script>
      let count = 0;
      const block = () => {
        count += 1;
        document.querySelector("#jobs").insertAdjacentHTML("beforeend",
          '<div><h4>Work Experience ' + count + '</h4><label>Job Title <input name="title"></label>' +
          '<label>Company <input name="company"></label>' +
          '<div><label>From</label><div><input aria-label="Month" name="month"><input aria-label="Year" name="year"></div></div></div>');
      };
      block();
      const more = document.createElement("button");
      more.type = "button";
      more.textContent = "Add Another";
      // What the last set held when the next was asked for.
      window.heldAtAdd = [];
      more.addEventListener("click", () => {
        window.heldAtAdd.push([...document.querySelectorAll("#jobs input[name=company]")].at(-1).value);
        block();
      });
      document.querySelector("#jobs").after(more);
    </script>`;
  const settings = await context.newPage();
  await settings.goto(extension.popupUrl);
  await settings.evaluate(async () => {
    const { createProtectedStorage } = await import("../vault/compose.js");
    await createProtectedStorage(chrome).storage.set("details", {
      details: {},
      answers: {},
      experience: [
        { company: "Globex", title: "Lead", from: "July 2017", to: "02/2021" },
        { company: "Acme", title: "Director", from: "03/2021", to: "Present" },
      ],
    });
  });
  await settings.close();

  const site = await context.newPage();
  await site.goto("http://careers.test/history");
  const popup = await context.newPage();
  await popup.goto(extension.popupUrl);
  await site.bringToFront();
  await popup.reload();
  await popup.getByRole("button", { name: "Fill this form" }).evaluate((button) => button.click());

  await expect(site.locator("parakh-fill")).toContainText("Added 1 more job from your details.", { timeout: 20_000 });
  const held = (name) => site.locator(`input[name="${name}"]`).evaluateAll((all) => all.map((box) => box.value));
  expect(await held("company")).toEqual(["Acme", "Globex"]);
  // The latest job was filled before the set for the one before it was asked for.
  expect(await site.evaluate(() => window.heldAtAdd)).toEqual(["Acme"]);
  await expect(site.locator("parakh-fill")).toContainText("Filled answers (9)");
  expect(await held("month")).toEqual(["03", "07"]);
  expect(await held("year")).toEqual(["2021", "2017"]);
  if (process.env.PARAKH_SHOTS) await site.screenshot({ path: `${process.env.PARAKH_SHOTS}/jobs.png` });
  await site.close();
});
