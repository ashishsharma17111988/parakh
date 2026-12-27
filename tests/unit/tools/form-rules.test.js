import assert from "node:assert/strict";
import { test } from "node:test";
import { progressOf } from "../../../src/tools/form-rules.js";

test("a long statement is only named in the popup's list", () => {
  const long = "x".repeat(200);
  const { yours } = progressOf([{ type: "checkbox", label: long, filled: false }], false);
  assert.equal(yours[0], `${"x".repeat(80)}\u2026`);
});
