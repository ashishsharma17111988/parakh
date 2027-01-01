import { test } from "node:test";
import assert from "node:assert/strict";
import { statedYears } from "../../../src/tools/stated-years.js";

for (const [text, years] of [
  ["we have been around for 25 years. we need 5+ years in java.", 5],
  ["founded 30 years ago. experience: 4 years", 4],
  ["a contract of 2 years. 6-8 years of experience", 6],
  ["a developer for 10 yrs", 10],
  ["we\u2019ve been hiring for 12 years.", NaN],
  ["no number here", NaN],
])
  test(`${years} years in: ${text}`, () => assert.equal(statedYears(text), years));
