import { test, expect } from "@playwright/test";
import { showFillPanel } from "../../src/ports/fill-panel.js";
import { readFormFields } from "../../src/ports/form-fields.js";

// The box is closed to the page, and so to Playwright.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const { Element } = window;
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      return attach.call(this, { ...options, mode: "open" });
    };
  });
  await page.goto("about:blank"); // the page already open did not get it
});

// Two steps of one form, as a site that never loads a new page shows them.
async function filled(page) {
  await page.setContent(`
    <div id="one"><label for="home">Home phone</label><input id="home"></div>
    <div id="two" style="display: none"><label for="job">Job title</label><input id="job"></div>`);
  const [home] = await page.evaluate(readFormFields);
  await page.evaluate(showFillPanel, { mode: "done", values: [], open: [{ ...home, options: [] }] });
  return page.locator("parakh-fill");
}
const next = (page) =>
  page.evaluate(() => {
    document.getElementById("one").style.display = "none";
    document.getElementById("two").style.display = "";
  });

test("drops the list once the form shows its next step", async ({ page }) => {
  const box = await filled(page);
  await expect(box.getByText("Home phone")).toBeVisible();
  await next(page);
  await expect(box.getByRole("button", { name: "Fill this page" })).toBeVisible();
  await expect(box.getByRole("button", { name: "Review this job" })).toBeVisible();
  await expect(box.getByText(/new step/)).toHaveCount(0);
  await expect(box.getByText("Home phone")).toHaveCount(0);
});

test("keeps the list when the step only draws its question again", async ({ page }) => {
  const box = await filled(page);
  await page.evaluate(() => {
    const step = document.getElementById("one");
    step.replaceChildren(...[...step.children].map((one) => one.cloneNode(true)));
  });
  await page.waitForTimeout(1500);
  await expect(box.getByText("Home phone")).toBeVisible();
});

test("a box put away stays away when the step changes", async ({ page }) => {
  const box = await filled(page);
  await box.getByRole("button", { name: "Minimize" }).click();
  await next(page);
  const review = box.locator("button", { hasText: "Review this job" });
  await expect(review).toBeAttached();
  await expect(review).toBeHidden();
});
