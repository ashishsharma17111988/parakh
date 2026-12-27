import { test } from "node:test";
import assert from "node:assert/strict";
import { toBase64 } from "../../../src/tools/base64.js";

test("writes the same base64 as Node, however big the bytes are", () => {
  const bytes = Uint8Array.from({ length: 500_001 }, (_, at) => at % 256);
  assert.equal(toBase64(bytes), Buffer.from(bytes).toString("base64"));
  assert.equal(toBase64(bytes.buffer), toBase64(bytes));
});
