import { test } from "node:test";
import assert from "node:assert/strict";
import { validate } from "../../../src/agent/schema.js";

const schema = {
  type: "object",
  required: ["skills"],
  additionalProperties: false,
  properties: {
    skills: { type: "array", minItems: 1, items: { type: "string", minLength: 2 } },
    years: { type: "integer" },
    mode: { type: "string", enum: ["remote", "onsite"] },
  },
};

test("a valid value has no errors", () => {
  assert.deepEqual(validate({ skills: ["js"], years: 3, mode: "remote" }, schema), []);
});

test("a missing required field is named", () => {
  assert.deepEqual(validate({}, schema), ["arguments.skills is required"]);
});

test("the wrong type is reported with what was received", () => {
  assert.deepEqual(validate({ skills: "js" }, schema), ["arguments.skills must be an array, got string"]);
  assert.deepEqual(validate({ skills: ["js"], years: 2.5 }, schema), ["arguments.years must be an integer, got number"]);
});

test("null is not accepted as an object", () => {
  assert.deepEqual(validate(null, schema), ["arguments must be an object, got null"]);
});

test("array items are checked and the error shows the index", () => {
  assert.deepEqual(validate({ skills: ["js", 5] }, schema), ["arguments.skills[1] must be a string, got number"]);
});

test("minItems and minLength are enforced", () => {
  assert.match(validate({ skills: [] }, schema)[0], /at least 1 item/);
  assert.match(validate({ skills: ["j"] }, schema)[0], /at least 2 character/);
});

test("enum values are listed in the error", () => {
  assert.match(validate({ skills: ["js"], mode: "hybrid" }, schema)[0], /one of: remote, onsite/);
});

test("extra fields are rejected when additionalProperties is false", () => {
  assert.deepEqual(validate({ skills: ["js"], extra: 1 }, schema), ["arguments.extra is not an allowed field"]);
});

test("NaN and Infinity are not numbers", () => {
  const numeric = { type: "number" };
  assert.equal(validate(Number.NaN, numeric).length, 1);
  assert.equal(validate(Number.POSITIVE_INFINITY, numeric).length, 1);
});

test("maxLength, maxItems, minimum and maximum are enforced", () => {
  assert.match(validate("abcd", { type: "string", maxLength: 3 })[0], /at most 3 character/);
  assert.match(validate([1, 2, 3], { type: "array", maxItems: 2 })[0], /at most 2 item/);
  assert.match(validate(-1, { type: "number", minimum: 0 })[0], /at least 0/);
  assert.match(validate(61, { type: "number", maximum: 60 })[0], /at most 60/);
  assert.deepEqual(validate(60, { type: "number", minimum: 0, maximum: 60 }), []);
});
