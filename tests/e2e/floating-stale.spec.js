import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const script = readFileSync(new URL("../../src/content/floating.js", import.meta.url), "utf8");

// Stands in for the extension APIs, which stop working once it is reloaded.
const start = () => {
  const extension = { alive: true };
  const listener = { addListener: () => {} };
  window.chrome = {
    runtime: {
      get id() {
        return extension.alive ? "parakh" : undefined;
      },
      getURL: (path) => {
        if (!extension.alive) throw new Error("Extension context invalidated.");
        return `about:blank#${path}`;
      },
      onMessage: listener,
    },
    storage: {
      onChanged: listener,
      local: { get: async () => ({ floatingIcon: true }), set: async () => {} },
    },
  };
  window.extension = extension;
};

test("after the extension is reloaded, an old page drops its icon without an error", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.setContent("<h1>A job</h1>");
  await page.evaluate(start);
  await page.addScriptTag({ content: script });
  await expect(page.locator("parakh-float")).toHaveCount(1);

  await page.evaluate(() => (window.extension.alive = false));
  await page.mouse.click(1000 - 40, 700 - 48); // the icon; its shadow root is closed
  await expect(page.locator("parakh-float")).toHaveCount(0);
  expect(errors).toEqual([]);

  // The reloaded extension puts its script in again, and the icon is back.
  await page.evaluate(start);
  await page.addScriptTag({ content: script });
  await expect(page.locator("parakh-float")).toHaveCount(1);
});

test("a small close button shows on hover, and takes Parakh off the page", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.setContent("<h1>A job</h1>");
  await page.evaluate(start);
  await page.addScriptTag({ content: script });
  await expect(page.locator("parakh-float")).toHaveCount(1);
  const badge = { x: 1000 - 21, y: 700 - 67 }; // the shadow root is closed

  await page.mouse.click(badge.x, badge.y); // hidden until the icon is under the pointer
  await expect(page.locator("parakh-float")).toHaveCount(1);
  await page.mouse.move(1000 - 40, 700 - 48);
  await page.mouse.move(badge.x, badge.y);
  if (process.env.PARAKH_SHOTS) await page.screenshot({ path: `${process.env.PARAKH_SHOTS}/icon-x.png` });
  await page.mouse.click(badge.x, badge.y);
  await expect(page.locator("parakh-float")).toHaveCount(0);
});
