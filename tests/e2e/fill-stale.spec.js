// A page left open while Parakh was updated can no longer reach it.
import { test, expect } from "@playwright/test";
import { showFillPanel } from "../../src/ports/fill-panel.js";
import { openFillBoxes } from "../helpers/open-fill-boxes.js";

const UPDATED = /^Parakh was updated\. Reload this page/;
const salary = { id: "1", label: "Expected salary", type: "text", options: [] };

test.beforeEach(async ({ page }) => {
  await openFillBoxes(page);
  await page.evaluate(() => {
    const sendMessage = () => {
      throw new Error("Extension context invalidated.");
    };
    window.chrome = { runtime: { sendMessage } };
  });
});

for (const name of ["Save", "Fill this form", "Open in a new tab"])
  test(`${name} says to reload, and keeps what was typed`, async ({ page }) => {
    await page.evaluate(showFillPanel, { mode: "done", values: [], open: [salary] });
    const box = page.locator("parakh-fill");
    await box.getByLabel("Expected salary").fill("24 LPA");
    await box.getByRole("button", { name, exact: true }).click();
    await expect(box.getByText(UPDATED)).toBeVisible();
    await expect(box.getByLabel("Expected salary")).toHaveValue("24 LPA");
    await expect(box.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  });

test("the small button says so too, and the box can still be closed", async ({ page }) => {
  await page.evaluate(showFillPanel, { mode: "button" });
  const box = page.locator("parakh-fill");
  await box.getByRole("button", { name: "Fill this page" }).click();
  await expect(box.getByText(UPDATED)).toBeVisible();
  await box.getByRole("button", { name: "Remove the Parakh button" }).click();
  await expect(box).toHaveCount(0);
});
