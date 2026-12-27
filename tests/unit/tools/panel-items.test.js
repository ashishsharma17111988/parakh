import { test } from "node:test";
import assert from "node:assert/strict";
import { asQuestion, asValue } from "../../../src/tools/panel-items.js";

const box = { id: "p1", label: "Degree", type: "text", options: [], required: true, filled: false };

test("a box in a college block is named after it and grouped by its id", () => {
  const block = { id: "p0", title: "MIT" };
  assert.deepEqual(asValue("Degree", "BTech", false, block), {
    label: "Degree \u00b7 MIT",
    value: "BTech",
    ai: false,
    block: "p0",
  });
  assert.equal(asQuestion(box, false, block).block, "p0");
  assert.deepEqual(asValue("City", "Pune", true), { label: "City", value: "Pune", ai: true });
  assert.equal("filled" in asQuestion(box, true), false);
});
