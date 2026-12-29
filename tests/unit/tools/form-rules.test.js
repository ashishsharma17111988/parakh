import assert from "node:assert/strict";
import { test } from "node:test";
import { progressOf, withoutDialCode } from "../../../src/tools/form-rules.js";

test("a long statement is only named in the popup's list", () => {
  const long = "x".repeat(200);
  const { yours } = progressOf([{ type: "checkbox", label: long, filled: false }], false);
  assert.equal(yours[0], `${"x".repeat(80)}\u2026`);
});

test("the country code is left off where the form asks for it separately", () => {
  const box = (id, label) => ({ id, label });
  const fields = [box("c", "Country Phone Code*"), box("p", "Phone Number*"), box("n", "Full name")];
  const typed = (value) => withoutDialCode([{ id: "p", value }], fields)[0].value;
  assert.equal(typed("+91 - 8949099613"), "8949099613");
  assert.equal(typed("+91 89490 99613"), "89490 99613");
  assert.equal(typed("+918949099613"), "8949099613");
  assert.equal(typed("+4915112345678"), "15112345678");
  assert.equal(typed("+971501234567"), "501234567"); // a three digit code
  assert.equal(typed("+1-555-010-9999"), "555-010-9999");
  assert.equal(typed("+1 (555) 010 9999"), "(555) 010 9999");
  assert.equal(typed("(+91) 89490-99613"), "89490-99613");
  assert.equal(typed("- +91 - 8949099613"), "8949099613");
  assert.equal(typed("8949099613"), "8949099613");
  assert.equal(typed("- 8949099613"), "8949099613");
  assert.equal(withoutDialCode([{ id: "p", value: "- 1" }], [box("p", "Phone Number")])[0].value, "1");
  const plan = [{ id: "p", value: "+91 1" }];
  assert.deepEqual(withoutDialCode(plan, [box("p", "Phone Number")]), plan);
});
