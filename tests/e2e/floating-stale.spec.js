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
