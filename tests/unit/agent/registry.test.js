import { test } from "node:test";
import assert from "node:assert/strict";
import { createRegistry } from "../../../src/agent/registry.js";

const adder = {
  descriptor: {
    name: "add",
    description: "Add two numbers and return the sum.",
    parameters: {
      type: "object",
      required: ["a", "b"],
      additionalProperties: false,
      properties: { a: { type: "number" }, b: { type: "number" } },
    },
  },
  run: ({ a, b }) => ({ ok: true, data: { sum: a + b } }),
};

const exploder = {
  descriptor: { name: "boom", description: "Always throws.", parameters: { type: "object" } },
  run: () => {
    throw new Error("secret internal detail");
  },
};

const sloppy = {
  descriptor: { name: "sloppy", description: "Returns the wrong shape.", parameters: { type: "object" } },
  run: () => "not a result",
};

const registry = createRegistry([adder, exploder, sloppy]);

test("descriptors use the OpenAI function tool format", () => {
  const [first] = registry.descriptors();
  assert.equal(first.type, "function");
  assert.equal(first.function.name, "add");
  assert.equal(first.function.description, adder.descriptor.description);
  assert.deepEqual(first.function.parameters, adder.descriptor.parameters);
});

test("run accepts arguments as JSON text, which is how the model sends them", async () => {
  assert.deepEqual(await registry.run("add", '{"a":1,"b":2}'), { ok: true, data: { sum: 3 } });
});

test("run accepts an already parsed object", async () => {
  assert.deepEqual(await registry.run("add", { a: 1, b: 2 }), { ok: true, data: { sum: 3 } });
});

test("an unknown tool lists the available ones", async () => {
  const result = await registry.run("nope", "{}");
  assert.equal(result.ok, false);
  assert.match(result.error, /Unknown tool "nope"/);
  assert.match(result.error, /Available tools: add, boom, sloppy/);
});

test("invalid JSON gives an error the model can act on", async () => {
  const result = await registry.run("add", "{a:");
  assert.equal(result.ok, false);
  assert.match(result.error, /valid JSON/);
});

test("JSON that is not an object is rejected", async () => {
  for (const raw of ["[1,2]", "7", "null"]) {
    assert.equal((await registry.run("add", raw)).ok, false);
  }
});

test("schema violations are listed", async () => {
  const result = await registry.run("add", '{"a":"x"}');
  assert.equal(result.ok, false);
  assert.match(result.error, /Invalid arguments for add/);
  assert.match(result.error, /arguments\.a must be a number, got string/);
  assert.match(result.error, /arguments\.b is required/);
});

test("a tool that throws becomes an error result without leaking the message", async () => {
  const result = await registry.run("boom", "{}");
  assert.equal(result.ok, false);
  assert.doesNotMatch(result.error, /secret internal detail/);
});

test("a tool that returns the wrong shape becomes an error result", async () => {
  const result = await registry.run("sloppy", "{}");
  assert.equal(result.ok, false);
  assert.match(result.error, /unexpected result/);
});

test("empty arguments count as an empty object", async () => {
  assert.equal((await registry.run("boom", "")).ok, false);
  assert.match((await registry.run("add", "")).error, /required/);
});

test("duplicate tool names are a programming error", () => {
  assert.throws(() => createRegistry([adder, adder]), /Duplicate tool name: add/);
});

test("an overlong unknown tool name is clipped in the error", async () => {
  const result = await registry.run("x".repeat(500), "{}");
  assert.ok(result.error.length < 200);
});
