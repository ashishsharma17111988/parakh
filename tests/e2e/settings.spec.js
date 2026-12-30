import { test, expect } from "@playwright/test";
import { launchExtension } from "../helpers/launch-extension.js";
import { makeDocx, makePdf } from "../helpers/make-files.js";

let extension;
let context;
let settingsUrl;

test.beforeAll(async () => {
  extension = await launchExtension();
  ({ context, settingsUrl } = extension);
});

test.afterAll(() => extension?.close());

const PASS = "correct horse battery";

async function openSettings(section = "") {
  const page = await context.newPage();
  await page.goto(settingsUrl);
  // isVisible() does not wait, so first wait for whichever of the three screens the page draws.
  const screen = page
    .getByRole("heading", { name: /Create your passphrase|Parakh is locked/ })
    .or(page.getByRole("button", { name: "Lock now" }));
  await expect(screen).toBeVisible();
  if (await page.getByRole("heading", { name: "Create your passphrase" }).isVisible()) {
    await page.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill(PASS);
    await page.getByLabel("Type it again", { exact: true }).fill(PASS);
    await page.getByLabel("Passphrase hint (optional)", { exact: true }).fill("a horse story");
    await page.getByRole("button", { name: "Create passphrase" }).click();
  } else if (await page.getByRole("heading", { name: "Parakh is locked" }).isVisible()) {
    await page.getByLabel("Passphrase", { exact: true }).fill(PASS);
    await page.getByRole("button", { name: "Unlock" }).click();
  }
  await expect(page.getByRole("button", { name: "Lock now" })).toBeVisible();
  if (section) await page.goto(`${settingsUrl}#${section}`);
  return page;
}

const asFile = (name, buffer) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(buffer) });

test("uploading a PDF, a Word file and a text file fills the resume box", async () => {
  const page = await openSettings("resume");
  const resume = page.getByLabel(/Resume text/);

  await page
    .getByLabel(/Upload a PDF/)
    .setInputFiles(asFile("cv.pdf", makePdf(["Asha Rao", "Backend engineer with Node.js"])));
  await expect(resume).toHaveValue(/Backend engineer with Node\.js/);

  await page
    .getByLabel(/Upload a PDF/)
    .setInputFiles(asFile("cv.docx", makeDocx(["Word resume: Kubernetes and Docker"])));
  await expect(resume).toHaveValue(/Kubernetes and Docker/);

  await page.getByLabel(/Upload a PDF/).setInputFiles(asFile("cv.txt", "Plain text resume with SQL and Python"));
  await expect(resume).toHaveValue(/SQL and Python/);

  await page.getByLabel(/Upload a PDF/).setInputFiles(asFile("cv.png", "x"));
  await expect(page.getByText(/reads PDF, Word/)).toBeVisible();
  await page.close();
});

test("a LinkedIn PDF fills the profile text box", async () => {
  const page = await openSettings("linkedin");
  await page
    .getByLabel("Your LinkedIn PDF")
    .setInputFiles(asFile("Profile.pdf", makePdf(["Asha Rao", "Experience at Globex with Kafka"])));
  await expect(page.getByLabel(/Profile text/)).toHaveValue(/Globex with Kafka/);
  await expect(page.getByText("Read Profile.pdf.")).toBeVisible();
  if (process.env.PARAKH_SHOTS)
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/linkedin-pdf.png`, fullPage: true });
  await page.close();
});

test("the profile saves and survives a reload, and bad input shows errors", async () => {
  const page = await openSettings("resume");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("alert")).toContainText("Add your resume");

  await page.getByLabel(/Resume text/).fill("Backend engineer, six years of Node.js and SQL.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your resume");
  await page.getByRole("link", { name: "All settings" }).click();
  await expect(page.getByRole("link", { name: "All settings" })).toBeHidden();
  await page.getByRole("link", { name: /Skills and preferences/ }).click();
  await page.getByLabel("Add a skill").fill("Node.js, SQL");
  await page.getByLabel("Add a skill").press("Enter");
  await page.getByLabel("Your notice period in days").fill("60");
  await page.getByLabel("Remote").check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");

  await page.goto(`${settingsUrl}#preferences`);
  await page.reload();
  await expect(page.getByRole("list", { name: "Your skills" }).getByRole("listitem")).toHaveText([/Node\.js/, /SQL/]);
  await expect(page.getByLabel("Remote")).toBeChecked();
  await page.goto(`${settingsUrl}#resume`);
  await expect(page.getByLabel(/Resume text/)).toHaveValue(/six years/);
  await page.close();
});

test("saving returns to the guide, and details are drafted as soon as a resume is saved", async () => {
  let sent;
  let asked = 0; // for the resume saved here, not one left by an earlier test
  let release;
  const held = new Promise((resolve) => (release = resolve));
  let finishRefine;
  const refining = new Promise((resolve) => (finishRefine = resolve));
  await context.route("http://127.0.0.1:8000/details", async (route) => {
    sent = route.request().postDataJSON();
    if (sent.profile.resumeText.includes("Asha Rao") && ++asked === 1) await held;
    if (sent.answers["Tell us about yourself"]?.includes("payments")) await refining;
    return route.fulfill({
      json: {
        details: { email: "asha@example.com" },
        answers: { "Tell us about yourself": "I build services." },
        education: [{ school: "State College", degree: "B.Tech" }],
        experience: [{ company: "Acme", title: "Tester", description: "Built payments." }],
      },
    });
  });
  const page = await openSettings("resume");
  await page.getByLabel(/Resume text/).fill("Asha Rao, asha@example.com, backend engineer.");
  await page.getByRole("button", { name: "Save profile" }).click();
  const guide = page.getByRole("region", { name: /Get started/ });
  await expect(guide).toContainText("Adding LinkedIn too gives better results.");
  await expect(guide.getByRole("link", { name: "Add LinkedIn" })).toBeVisible();
  await expect(guide).toContainText("Gathering your details from your resume");
  if (process.env.PARAKH_SHOTS) await guide.screenshot({ path: `${process.env.PARAKH_SHOTS}/gathering.png` });
  release();
  await expect(guide.getByRole("link", { name: "View resume" })).toBeVisible();
  await expect(guide.getByRole("link", { name: "Check details" })).toBeVisible();
  if (process.env.PARAKH_SHOTS)
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/guide.png`, fullPage: true });
  await page.getByRole("link", { name: /Your details/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your details");
  await expect(page.getByLabel("Email")).toHaveValue("asha@example.com");
  await expect(page.getByText("From resume")).toBeVisible();
  expect(sent.profile.resumeText).toContain("Asha Rao");
  await expect(page.getByText("Drafted by AI")).toBeVisible();
  await page.getByLabel("Tell us about yourself").fill("I build services, mostly payments.");
  await page.getByRole("button", { name: "Refine with AI" }).click();
  // A cover holds the page until the answer is in, and Esc does not lift it.
  const cover = page.getByRole("dialog", { name: "AI is working" });
  await expect(cover).toContainText("AI is working its magic");
  await page.keyboard.press("Escape");
  await expect(cover).toBeVisible();
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/refining.png` });
  finishRefine();
  await expect(cover).toBeHidden();
  await expect(page.getByLabel("Tell us about yourself")).toHaveValue("I build services.");
  await expect(page.locator("#details-status")).toHaveText("\u2713 AI refinement is done.");
  await expect(page.getByRole("note")).toHaveText("Check these, then approve and save");
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/refined.png` });
  // One press takes an answer back to what was in the box before.
  const back = page.getByRole("button", { name: "Back to what you wrote" });
  await back.click();
  await expect(page.getByLabel("Tell us about yourself")).toHaveValue("I build services, mostly payments.");
  await expect(back).toHaveCount(0);
  await page.getByLabel("Tell us about yourself").fill("I build services.");
  // When it fails the cover goes away and says why.
  await context.route("http://127.0.0.1:8000/details", (route) => route.abort(), { times: 1 });
  await page.getByRole("button", { name: "Refine with AI" }).click();
  await expect(page.locator("#details-status")).toHaveText(/^\u2715 /);
  await expect(cover).toBeHidden();
  await expect(page.getByRole("note")).toHaveCount(0);
  expect(sent.answers).toEqual({ "Tell us about yourself": "I build services, mostly payments." });
  await page.getByLabel("City").fill("Pune");
  await expect(page.getByLabel("School or university")).toHaveValue("State College");
  await expect(page.getByLabel("Description")).toHaveValue("Built payments.");
  await expect(page.getByRole("button", { name: "Add a job" })).toBeVisible();
  await page.getByRole("button", { name: "Add a college" }).click();
  await page.getByLabel("School or university").last().fill("City Institute");
  await page.getByLabel("Degree").last().fill("Diploma");
  if (process.env.PARAKH_SHOTS)
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/details.png`, fullPage: true });
  await page.getByRole("button", { name: "Approve and save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await page.goto(`${settingsUrl}#details`);
  await page.reload();
  await expect(page.getByLabel("City")).toHaveValue("Pune");
  await page.getByText("City Institute").click();
  await expect(page.getByLabel("Degree").last()).toHaveValue("Diploma");
  await page.getByRole("button", { name: "Remove this college" }).last().click();
  await expect(page.getByText("City Institute")).toHaveCount(0);
  expect(asked).toBe(2); // once after saving, once for Refine
  await page.goto(`${settingsUrl}#`);
  await expect(guide.getByRole("link", { name: "View or edit details" })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await guide.screenshot({ path: `${process.env.PARAKH_SHOTS}/done-links.png` });
  const [worker] = context.serviceWorkers();
  expect(JSON.stringify(await worker.evaluate(() => chrome.storage.local.get(null)))).not.toContain("Pune");
  await page.close();
});

test("the guide can be hidden and stays hidden", async () => {
  const page = await openSettings();
  await page.getByRole("button", { name: "Hide this guide" }).click();
  await expect(page.getByRole("heading", { name: /Get started/ })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("link", { name: /Your resume/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Get started/ })).toBeHidden();
  await page.getByRole("button", { name: "Show setup guide" }).click();
  await expect(page.getByRole("heading", { name: /Get started/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show setup guide" })).toBeHidden();
  await page.close();
});

test("only a linkedin profile address can be opened", async () => {
  const page = await openSettings("linkedin");
  await page.getByLabel("Profile address").fill("https://example.com/in/someone");
  await page.getByRole("button", { name: "Open my profile" }).click();
  await expect(page.getByText(/should look like https:\/\/www\.linkedin\.com/)).toBeVisible();
  await page.close();
});

test("the vault encrypts what is saved, locks, rejects a wrong passphrase and resets", async () => {
  const page = await openSettings("resume");
  await page.getByLabel(/Resume text/).fill("Distinctive resume sentence about Terraform.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");

  const [worker] = context.serviceWorkers();
  const stored = JSON.stringify(await worker.evaluate(() => chrome.storage.local.get(null)));
  expect(stored).not.toContain("Terraform");
  expect(stored).toContain('"vault"');

  await expect(page.locator("#app-bar nav")).toBeVisible();
  await page.getByRole("button", { name: "Lock now" }).click();
  await expect(page.getByRole("heading", { name: "Parakh is locked" })).toBeVisible();
  await expect(page.locator("#app-bar nav")).toBeHidden();
  // The popup and the tracker hide the menu too, and still lead to settings.
  for (const url of [extension.popupUrl, extension.settingsUrl.replace("settings/settings", "tracker/tracker")]) {
    const other = await context.newPage();
    await other.goto(url);
    await expect(other.getByRole("link", { name: "Forgot it? Reset in settings" })).toBeVisible();
    await expect(other.locator("#app-bar nav")).toBeHidden();
    await other.close();
  }
  await expect(page.getByText("Hint:")).toHaveCount(0);
  await page.getByRole("button", { name: "Show my hint" }).click();
  await expect(page.getByText("Hint: a horse story")).toBeVisible();
  await page.getByLabel("Passphrase", { exact: true }).fill("not the passphrase");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("That passphrase is not right.")).toBeVisible();
  await page.getByLabel("Passphrase", { exact: true }).fill(PASS);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByLabel(/Resume text/)).toHaveValue(/Terraform/);

  await page.getByRole("button", { name: "Lock now" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Forgot it? Reset Parakh" }).click();
  await expect(page.getByRole("heading", { name: "Create your passphrase" })).toBeVisible();
  const fresh = await context.newPage();
  await fresh.goto(extension.popupUrl);
  await expect(fresh.getByRole("link", { name: "Create passphrase" })).toBeVisible();
  await fresh.close();
  const after = JSON.stringify(await worker.evaluate(() => chrome.storage.local.get(null)));
  expect(after).not.toContain('"profile"');
  expect(after).not.toContain('"vault"');
  await page.close();
});

test("Find again shows it is working, and a LinkedIn profile saved while settings was closed is read", async () => {
  const asked = [];
  let answer;
  await context.route("http://127.0.0.1:8000/skills", async (route) => {
    asked.push(route.request().postDataJSON().profile);
    await new Promise((resolve) => (answer = resolve));
    await route.fulfill({ json: { skills: [] } });
  });
  // Saves to the profile the way the popup does, from whichever extension page is given.
  const save = (on, fields) =>
    on.evaluate(async (next) => {
      const { createProtectedStorage } = await import("../vault/compose.js");
      const { storage } = createProtectedStorage(chrome);
      await storage.update("profile", (current) => ({ ...current, ...next }));
    }, fields);
  const page = await openSettings("preferences");
  const find = page.getByRole("button", { name: "Find again" });
  const busy = page.getByRole("button", { name: /Finding/ });
  // Hovering the button says what it will do.
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeHidden();
  await find.hover();
  await expect(tip).toContainText("never removes any");
  await expect(tip).toBeInViewport();
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/find-tip.png` });
  await save(page, { resumeText: "Ran Kafka at Initech." });
  await expect.poll(() => asked.length).toBe(1);
  answer();
  await find.click();
  await expect(busy).toBeDisabled();
  await expect(busy.locator(".dots")).toBeAttached();
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/finding.png` });
  await expect.poll(() => asked.length).toBe(2);
  answer();
  await expect(find).toBeEnabled();
  await page.close();

  // "Use this page as my LinkedIn profile" in the popup, with no settings tab open.
  const popup = await context.newPage();
  await popup.goto(settingsUrl.replace("settings/settings.html", "popup/popup.html"));
  await save(popup, { linkedinText: "Led Kafka teams at Globex." });
  await popup.close();
  const again = await openSettings("preferences");
  await expect.poll(() => asked.length).toBe(3);
  expect(asked.at(-1).linkedinText).toBe("Led Kafka teams at Globex.");
  answer();
  await context.unroute("http://127.0.0.1:8000/skills");
  await again.close();
});

test("saving a changed resume asks the model for its skills, and chips can be removed", async () => {
  const asked = [];
  await context.route("http://127.0.0.1:8000/skills", async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { skills: ["Terraform", "Kafka"] } });
  });
  const page = await openSettings("resume");
  await page.getByLabel(/Resume text/).fill("Ran Terraform and Kafka at Globex.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await page.goto(`${settingsUrl}#preferences`);
  const skills = page.getByRole("list", { name: "Your skills" });
  await expect(skills.getByText("Terraform")).toBeVisible();
  expect(asked).toHaveLength(1);

  // Typing elsewhere survives adding and removing a skill, and Enter adds.
  await page.getByLabel("Preferred locations").fill("Pune");
  await page.getByLabel("Add a skill").fill("Scrum");
  await page.getByLabel("Add a skill").press("Enter");
  await expect(skills.getByText("Scrum")).toBeVisible();
  await page.getByRole("button", { name: "Remove Kafka" }).click();
  await expect(skills.getByText("Kafka")).toHaveCount(0);
  await expect(page.getByLabel("Preferred locations")).toHaveValue("Pune");
  if (process.env.PARAKH_SHOTS)
    await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/skills.png`, fullPage: true });

  // Saving preferences asks nothing. Find again does.
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings"); // or the save lands after the next step
  await page.goto(`${settingsUrl}#preferences`);
  expect(asked).toHaveLength(1);
  await page.getByRole("button", { name: "Find again" }).click();
  await expect(skills.getByText("Kafka")).toBeVisible();
  await expect(page.getByText("1 added with AI.")).toBeVisible();
  await context.unroute("http://127.0.0.1:8000/skills");
  await page.close();
});

test("preferred locations are picked from a list, and other places can still be kept", async () => {
  const page = await openSettings("preferences");
  const box = page.getByRole("combobox", { name: "Preferred locations" });
  const chips = page.getByRole("list", { name: "Your locations" });

  await box.fill("gurg");
  await expect(page.getByRole("option", { name: /Gurugram.*also Gurgaon/ })).toBeVisible();
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/city-list.png` });
  await box.press("Enter");
  await expect(chips.getByText("Gurugram, Haryana, India")).toBeVisible();

  await box.fill("ban");
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(chips.getByText("Bangkok, Thailand")).toBeVisible();
  await page.getByRole("button", { name: "Remove Bangkok, Thailand" }).click();
  await expect(chips.getByText("Bangkok, Thailand")).toHaveCount(0);

  await box.fill("mumb");
  await page.getByRole("option", { name: /^Mumbai/ }).click();
  await expect(chips.getByText("Mumbai, Maharashtra, India")).toBeVisible();
  await box.fill("Smallville");
  await box.press("Enter");
  await expect(chips.getByText("Smallville")).toBeVisible();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await page.goto(`${settingsUrl}#preferences`);
  await expect(chips.getByRole("listitem")).toContainText(["Gurugram", "Mumbai", "Smallville"]);
  await page.close();
});

test("Grok needs only a key, and the choice goes with the connection test", async () => {
  const asked = [];
  await context.route("http://127.0.0.1:8000/connection", async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  const page = await openSettings("model");
  await page.getByLabel("Service", { exact: true }).selectOption({ label: "Grok" });
  await expect(page.getByLabel("Service address")).toBeHidden();
  await expect(page.getByLabel("Model name")).toHaveAttribute("placeholder", "grok-4.7");
  await page.getByLabel("API key").fill("made-up-key");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Connected. The model is ready.")).toBeVisible();
  expect(asked).toEqual([{ model: { provider: "grok", model: "", baseUrl: "", apiKey: "made-up-key" } }]);

  await page.getByLabel("Service", { exact: true }).selectOption({ label: "Any other service" });
  await expect(page.getByLabel("Service address")).toBeVisible();
  await expect(page.getByLabel("API key")).toHaveValue("");
  await context.unroute("http://127.0.0.1:8000/connection");
  await page.close();
});

test("every AI service asks for what it needs, and what is sent matches it", async () => {
  const asked = [];
  await context.route("http://127.0.0.1:8000/connection", async (route) => {
    asked.push(route.request().postDataJSON().model);
    await route.fulfill({ json: { ok: true } });
  });
  const page = await openSettings("model");
  const service = page.getByLabel("Service", { exact: true });
  const box = {
    apiKey: page.getByLabel("API key"),
    model: page.getByLabel("Model name"),
    baseUrl: page.getByLabel("Service address"),
  };
  const typed = { apiKey: "made-up-key", model: "some-model", baseUrl: "https://ai.example/v1" };
  const needs = {
    openai: ["apiKey", "model"],
    claude: ["apiKey", "model"],
    grok: ["apiKey", "model"],
    gemini: ["apiKey", "model"],
    openrouter: ["apiKey", "model"],
    ollama: ["model"],
    compatible: ["apiKey", "model", "baseUrl"],
  };
  // A service added to the list has to be added here too.
  expect(await service.locator("option").evaluateAll((all) => all.map((one) => one.value).filter(Boolean))).toEqual(
    Object.keys(needs),
  );
  for (const [provider, fields] of Object.entries(needs)) {
    await service.selectOption(provider);
    for (const [name, input] of Object.entries(box)) {
      await expect(input).toBeVisible({ visible: fields.includes(name) });
      if (fields.includes(name)) await input.fill(typed[name]);
    }
    await page.getByRole("button", { name: "Test connection" }).click();
    await expect(page.getByText("Connected. The model is ready.")).toBeVisible();
    const sent = Object.fromEntries(Object.keys(box).map((name) => [name, fields.includes(name) ? typed[name] : ""]));
    expect(asked.at(-1)).toEqual({ provider, ...sent });
  }

  // These two have no usual model, and an address outside this computer has to be encrypted.
  await service.selectOption("openrouter");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("Enter the model name.")).toBeVisible();
  await service.selectOption("compatible");
  await box.model.fill("some-model");
  await box.baseUrl.fill("http://ai.example/v1");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/must start with https/)).toBeVisible();
  expect(asked).toHaveLength(Object.keys(needs).length);
  await context.unroute("http://127.0.0.1:8000/connection");
  await page.close();
});

test("the passphrase can be changed, and what was saved is still there", async () => {
  const page = await openSettings("resume");
  await page.getByLabel(/Resume text/).fill("A resume written before the change.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  const openForm = async () => {
    await page.goto(`${settingsUrl}#security`);
    await page.reload(); // clears what the last change said
    await page.locator("summary", { hasText: "Change passphrase" }).click();
  };
  const change = async (from, to) => {
    await page.getByLabel("Current passphrase").fill(from);
    await page.getByLabel("New passphrase (at least 10 characters)").fill(to);
    await page.getByRole("button", { name: "Change passphrase" }).click();
  };
  await openForm();
  await change("not the passphrase", "a brand new passphrase");
  await expect(page.getByText("The current passphrase is not right.")).toBeVisible();
  await change(PASS, "a brand new passphrase");
  await expect(page.getByText("Passphrase changed.")).toBeVisible();

  await page.getByRole("button", { name: "Lock now" }).click();
  const unlock = async (passphrase) => {
    await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
    await page.getByRole("button", { name: "Unlock" }).click();
  };
  await unlock(PASS);
  await expect(page.getByText("That passphrase is not right.")).toBeVisible();
  await unlock("a brand new passphrase");
  await expect(page.getByRole("button", { name: "Lock now" })).toBeVisible();
  await page.goto(`${settingsUrl}#resume`);
  await page.reload(); // so the text is read from storage, not left over on the page
  await expect(page.getByLabel(/Resume text/)).toHaveValue("A resume written before the change.");

  await openForm();
  await change("a brand new passphrase", PASS); // the other tests use it
  await expect(page.getByText("Passphrase changed.")).toBeVisible();
  await page.close();
});

test("half an hour without use locks Parakh, and the popup unlocks it again", async () => {
  const page = await openSettings();
  await page.close();
  // Moves the last use back instead of waiting.
  const lastUsed = (minutes) =>
    context.serviceWorkers()[0].evaluate(async (ago) => {
      const { vaultSession } = await chrome.storage.session.get("vaultSession");
      await chrome.storage.session.set({ vaultSession: { ...vaultSession, lastUsed: Date.now() - ago * 60_000 } });
    }, minutes);
  const popup = await context.newPage();
  await lastUsed(29);
  await popup.goto(extension.popupUrl);
  await expect(popup.getByRole("button", { name: "Review this job" })).toBeVisible();

  await lastUsed(31);
  await popup.reload();
  await expect(popup.getByRole("heading", { name: "Parakh is locked" })).toBeVisible();
  await expect(popup.getByRole("button", { name: "Review this job" })).toBeHidden();
  await popup.getByLabel("Passphrase", { exact: true }).fill(PASS);
  await popup.getByRole("button", { name: "Unlock" }).click();
  await expect(popup.getByRole("button", { name: "Review this job" })).toBeVisible();
  await popup.close();
});

test("the City box in Your details suggests cities", async () => {
  const page = await openSettings("details");
  const city = page.getByRole("combobox", { name: "City" });
  await city.fill("Jaipu");
  const option = page.getByRole("option", { name: /Jaipur/ });
  await expect(option).toContainText("Rajasthan, India");
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/city-details.png` });
  await city.press("Enter");
  await expect(city).toHaveValue("Jaipur");
  await expect(option).toBeHidden();
  await city.fill("Gurga");
  await page.getByRole("option", { name: /Gurugram/ }).click();
  await expect(city).toHaveValue("Gurugram");
  await page.close();
});

test("duplicate skills and questions are merged, shown, and can be kept separate", async () => {
  const page = await openSettings("preferences");
  const skills = page.getByRole("list", { name: "Your skills" });
  await page.getByLabel("Add a skill").fill("SDLC, Software Development Lifecycle");
  await page.getByLabel("Add a skill").press("Enter");
  await expect(skills.getByText("SDLC")).toBeVisible();
  await page.getByRole("button", { name: "Other names for SDLC" }).click();
  await expect(page.getByText("SDLC also covers")).toBeVisible();
  await page.getByRole("button", { name: "Keep separate" }).click();
  await expect(skills.getByText("Software Development Lifecycle")).toBeVisible();
  await expect(page.getByText("SDLC also covers")).toBeHidden();

  // Answers saved twice before this was done are joined when they are shown.
  await page.evaluate(async () => {
    const { createProtectedStorage } = await import(chrome.runtime.getURL("vault/compose.js"));
    await createProtectedStorage(chrome).storage.set("savedAnswers", [
      { question: "Tell us about yourself", value: "Old", page: "" },
      { question: "Introduce yourself", value: "I build web platforms.", page: "" },
    ]);
  });
  await page.goto(`${settingsUrl}#answers`);
  await page.reload();
  const boxes = page.locator("#answers-list textarea");
  await expect(page.getByText("Also answers: Introduce yourself")).toBeVisible();
  await expect(boxes).toHaveCount(1);
  await page.getByRole("button", { name: "Keep Tell us about yourself separate" }).click();
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await page.goto(`${settingsUrl}#answers`);
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(1)).toHaveValue("I build web platforms.");
  await page.close();
});
