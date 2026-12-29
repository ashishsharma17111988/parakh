import { test, expect } from "@playwright/test";
import { launchExtension } from "../helpers/launch-extension.js";

const PROFILE_URL = "https://www.linkedin.com/in/asha-rao/";
const LOADING = "<h1>Asha Rao</h1>"; // LinkedIn draws the rest a moment later
const LOADED = `<main><h1>Asha Rao</h1><p>Backend engineer</p>
  <h2>About</h2><p>${"I build payment services that people rely on. ".repeat(5)}</p>
  <h2>Activity</h2><p>Asha reposted: ten Haskell tricks</p>
  <h2>Experience</h2><p>Senior engineer at Globex, PostgreSQL and Docker</p>
  <h2>People you may know</h2><p>Vikram, COBOL specialist</p></main>`;
// Education arrives only once the end of the page has been scrolled to.
const LAZY = `${LOADED}<div style="height: 3000px"></div><div id="end">.</div><script>
  new IntersectionObserver(([seen], watcher) => {
    if (!seen.isIntersecting) return;
    document.querySelector("main").insertAdjacentHTML("beforeend", "<h2>Education</h2><p>State College, B.Tech</p>");
    watcher.disconnect();
  }).observe(document.getElementById("end"));
</script>`;

let extension;
let context;
let body;

test.beforeAll(async () => {
  // Stands in for the access a toolbar click gives, which a test cannot do.
  extension = await launchExtension({ hostPermissions: ["https://www.linkedin.com/*", "http://127.0.0.1/*"] });
  ({ context } = extension);
  await context.route("https://www.linkedin.com/**", (route) => route.fulfill({ contentType: "text/html", body }));
  await context.route("http://127.0.0.1:8000/**", (route) =>
    route.fulfill({ json: { skills: [], details: {}, answers: {} } }),
  );
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Lock now" })).toBeVisible();
  await settings.close();
});

test.afterAll(() => extension?.close());

async function popupOnProfile() {
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 300 });
  await popup.goto(extension.popupUrl);
  const profile = await context.newPage();
  await profile.goto(PROFILE_URL);
  await profile.bringToFront();
  await popup.reload();
  const save = popup.getByRole("button", { name: "Use this page as my LinkedIn profile" });
  await expect(save).toBeVisible();
  return { popup, profile, press: () => save.evaluate((button) => button.click()) };
}

test("on a LinkedIn profile the popup offers to save it, not to review a job", async () => {
  body = LOADED;
  const { popup, profile } = await popupOnProfile();
  await expect(popup.getByRole("button", { name: /Review this job/ })).toBeHidden();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/linkedin.png` });
  await popup.close();
  await profile.close();
});

test("saving the profile keeps the person's own sections and leaves out posts and other people", async () => {
  // Pressed before the page has loaded, it says so and saves nothing.
  body = LOADING;
  const { popup, profile, press } = await popupOnProfile();
  await press();
  await expect(popup.getByText(/almost no text yet/)).toBeVisible();

  body = LAZY;
  await profile.reload();
  await press();
  await expect(popup.getByText(/^Saved \d+ characters of your profile/)).toBeVisible();
  expect(await profile.evaluate(() => window.scrollY)).toBe(0);
  await popup.close();
  await profile.close();

  const settings = await context.newPage();
  await settings.goto(`${extension.settingsUrl}#linkedin`);
  const saved = settings.getByLabel(/Profile text/);
  await expect(saved).toHaveValue(/payment services[^]*Senior engineer at Globex[^]*State College/);
  await expect(saved).not.toHaveValue(/Haskell|COBOL|Vikram/);
  await expect(settings.getByLabel("Profile address")).toHaveValue(PROFILE_URL);
  await settings.close();
});
