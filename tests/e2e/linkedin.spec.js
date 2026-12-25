import { test, expect } from "@playwright/test";
import { launchExtension } from "../helpers/launch-extension.js";

test("on a LinkedIn profile the popup offers to save it, not to review a job", async () => {
  // Stands in for the access a toolbar click gives, which a test cannot do.
  const extension = await launchExtension({ hostPermissions: ["https://www.linkedin.com/*"] });
  const { context } = extension;
  await context.route("https://www.linkedin.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Asha Rao</h1>" }),
  );
  const settings = await context.newPage();
  await settings.goto(extension.settingsUrl);
  await settings.getByLabel("Passphrase (at least 10 characters)", { exact: true }).fill("correct horse battery");
  await settings.getByLabel("Type it again", { exact: true }).fill("correct horse battery");
  await settings.getByRole("button", { name: "Create passphrase" }).click();
  await expect(settings.getByRole("button", { name: "Lock now" })).toBeVisible();

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 380, height: 300 });
  await popup.goto(extension.popupUrl);
  const profile = await context.newPage();
  await profile.goto("https://www.linkedin.com/in/asha-rao/");
  await profile.bringToFront();
  await popup.reload();

  await expect(popup.getByRole("button", { name: "Use this page as my LinkedIn profile" })).toBeVisible();
  await expect(popup.getByRole("button", { name: /Review this job/ })).toBeHidden();
  if (process.env.PARAKH_SHOTS) await popup.screenshot({ path: `${process.env.PARAKH_SHOTS}/linkedin.png` });
  await extension.close();
});
