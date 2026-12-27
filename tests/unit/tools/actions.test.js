import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIONS, STEPS } from "../../../src/tools/actions.js";
import { fail } from "../../../src/tools/result.js";

test("no two messages share a name", () => {
  for (const names of [ACTIONS, STEPS]) assert.equal(new Set(Object.values(names)).size, Object.keys(names).length);
});

test("a failure carries the sentence to show", () => {
  assert.deepEqual(fail("No."), { ok: false, error: "No." });
});
