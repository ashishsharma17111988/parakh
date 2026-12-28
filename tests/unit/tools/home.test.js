import { test } from "node:test";
import assert from "node:assert/strict";
import { planHome } from "../../../src/tools/home.js";

const saved = { details: { city: "Gurgaon" }, answers: {} };
const box = (label, options, more = {}) => ({ id: "p1", label, type: "select", options, filled: false, ...more });
const COUNTRIES = ["United States", "India"];

test("country and state come from the city, matched to what the form offers", () => {
  assert.deepEqual(planHome([box("* Country/Region", COUNTRIES)], saved, "country"), { id: "p1", value: "India" });
  const state = box("State/Region/Province*", ["Haryana", "Delhi"]);
  assert.deepEqual(planHome([state], saved, "state"), { id: "p1", value: "Haryana" });
  const typed = { ...box("Country", []), type: "text" };
  assert.equal(planHome([typed], saved, "country").value, "India");
});

test("only a value the site picked itself may be replaced", () => {
  const preset = box("Country", COUNTRIES, { filled: true, preset: true });
  assert.equal(planHome([preset], saved, "country").replace, true);
  assert.equal(planHome([{ ...preset, preset: undefined }], saved, "country"), null);
});

test("nothing is guessed", () => {
  assert.equal(planHome([box("Country of citizenship", COUNTRIES)], saved, "country"), null);
  assert.equal(planHome([box("Country", ["France"])], saved, "country"), null);
  assert.equal(planHome([box("Country", COUNTRIES)], { details: { city: "Atlantis" } }, "country"), null);
  assert.equal(planHome([box("Country", COUNTRIES)], null, "country"), null);
  assert.equal(planHome([{ ...box("Country", COUNTRIES), type: "radio" }], saved, "country"), null);
});

test("a saved answer to the same question counts before the city", () => {
  const answers = { "Country / Region": "United States" };
  assert.equal(planHome([box("Country/Region*", COUNTRIES)], { ...saved, answers }, "country").value, "United States");
});
