import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CALL_LIMIT, parseCallLimit, readCallLimit, saveCallLimit } from "../../../src/tools/call-limit.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

test("a limit is a whole number in range, and empty means the usual one", () => {
  assert.deepEqual(parseCallLimit(" 4 "), { ok: true, limit: 4 });
  assert.deepEqual(parseCallLimit("20"), { ok: true, limit: 20 });
  assert.deepEqual(parseCallLimit(""), { ok: true, limit: 10 });
  for (const bad of ["3", "21", "6.5", "many"]) assert.match(parseCallLimit(bad).error, /from 4 to 20/);
});

test("the usual limit applies until one is saved", async () => {
  const storage = memoryStorage({});
  assert.equal(await readCallLimit(storage), 10);
  await saveCallLimit(storage, 6);
  assert.equal(await readCallLimit(storage), 6);
});

test("the server and the settings page use the same numbers", () => {
  const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
  const { least, usual, most } = CALL_LIMIT;
  assert.ok(
    read("server/parakh/review.py").includes(`LEAST_CALLS, USUAL_CALLS, MOST_CALLS = ${least}, ${usual}, ${most}`),
  );
  const page = read("src/settings/settings.html");
  assert.ok(page.includes(`min="${least}" max="${most}"`) && page.includes(`Choose from ${least} to ${most}.`));
});
