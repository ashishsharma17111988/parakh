import { test } from "node:test";
import assert from "node:assert/strict";
import { createSuggestLine } from "../../../src/background/suggest-line.js";

const run = { card: { match: { missing: [{ skill: "kubernetes" }] } } };
const make = (suggest = async (body) => ({ line: "L", sent: body }), current = run) => createSuggestLine({ currentRun: async () => current, server: { suggest } });

test("sends a missing skill and the trimmed description", async () => {
  const { data } = await make()({ skill: "kubernetes", done: "  Ran it at Globex  " });
  assert.deepEqual(data.sent, { skill: "kubernetes", done: "Ran it at Globex" });
});

test("refuses other skills, thin descriptions and no review", async () => {
  assert.match((await make()({ skill: "rust", done: "Ran it at Globex" })).error, /Review the job again/);
  assert.match((await make()({ skill: "kubernetes", done: "yes" })).error, /10 to 500/);
  assert.equal((await make(undefined, null)({ skill: "kubernetes", done: "Ran it at Globex" })).ok, false);
});

test("passes on the server's reason", async () => {
  const failing = make(async () => { throw new Error("The draft added a number."); });
  assert.deepEqual(await failing({ skill: "kubernetes", done: "Ran it at Globex" }), { ok: false, error: "The draft added a number." });
});
