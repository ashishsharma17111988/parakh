import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plainQuestion, SAME_QUESTION, sameMeaning } from "../../../src/tools/same-question.js";
import { textNorm } from "../../../src/tools/text-norm.js";

test("the wordings merged here are the ones the server fills from", () => {
  const source = readFileSync(new URL("../../../server/parakh/forms.py", import.meta.url), "utf8");
  const [, table] = /^SAME_QUESTION = (\[\n[\s\S]*?\n\])$/m.exec(source);
  assert.deepEqual(SAME_QUESTION, JSON.parse(table.replace(/,(\s*\])/g, "$1")));
});

test("two questions are one only when filling also takes them as one", () => {
  assert.ok(sameMeaning("Tell us about yourself?", "Introduce yourself"));
  assert.ok(sameMeaning("Notice period", "notice period:"));
  assert.ok(!sameMeaning("Expected salary", "Current salary"));
  assert.ok(!sameMeaning("\u0928\u093e\u092e", "\u0936\u0939\u0930"));
  assert.equal(plainQuestion(" \u0928\u093e\u092e "), "\u0928\u093e\u092e");
  assert.equal(textNorm("C++ / C#"), "c++ c#");
});
