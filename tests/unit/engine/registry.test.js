import { test } from "node:test";
import assert from "node:assert/strict";
import { problemsWith } from "../../../src/engine/check-arguments.js";
import { createRegistry } from "../../../src/engine/registry.js";

test("a tool that throws becomes an answer, and only the error's kind is logged", (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const boom = () => {
    throw new TypeError("resume text");
  };
  const registry = createRegistry([{ name: "boom", parameters: { type: "object", properties: {} }, run: boom }]);
  assert.match(registry.run("boom", "{}").error, /failed unexpectedly/);
  assert.deepEqual(logged.mock.calls[0].arguments, ["Tool boom failed: TypeError"]);
});

test("a name that is not a plain word is written as jsonschema writes it", () => {
  const schema = { type: "object", properties: { "a b": { type: "string" } } };
  assert.deepEqual(problemsWith({ "a b": 'it\'s "x"\n' }, schema), []);
  assert.equal(problemsWith({ "a b": 1 }, schema)[0].path, "$['a b']");
});
