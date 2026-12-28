import { test } from "node:test";
import assert from "node:assert/strict";
import { closedWhy, skippedWhy } from "../../../src/tools/job-words.js";

const at = "2026-12-22T10:00:00Z";

test("a skipped job says its rating, when it has one, and the day", () => {
  assert.match(skippedWhy({ score: 90, missing: 1, skippedAt: at }), /^90 out of 100, 1 skill missing\. Skipped on /);
  assert.match(skippedWhy({ score: 70, skippedAt: at }), /^70 out of 100\. Skipped on /);
  assert.match(skippedWhy({ skippedAt: at }), /^Skipped on /);
});

test("a closed job says how it was found out, when the day is known", () => {
  assert.match(closedWhy({ closedAt: at, closedSeen: true }), /^Parakh saw the closed notice on /);
  assert.match(closedWhy({ closedAt: at }), /^You marked it closed on /);
  assert.equal(closedWhy({}), "");
});
