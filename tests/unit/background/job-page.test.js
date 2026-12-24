import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_PAGE_CHARS, createJobPage } from "../../../src/background/job-page.js";

const page = (text) => createJobPage(async () => ({ ok: true, data: { title: "t", url: "u", text } }));

test("offers the paste box when the tab cannot be used", async () => {
  assert.equal((await createJobPage(async () => ({ ok: false, error: "no" }))()).offerPaste, true);
  assert.equal((await page("short")()).offerPaste, true);
});

test("takes pasted text over the tab", async () => {
  const text = "x".repeat(MIN_PAGE_CHARS);
  assert.equal((await page("y".repeat(200))({ pastedText: text })).data.text, text);
  assert.match((await page("")({ pastedText: "tiny" })).error, /Paste the whole/);
});
