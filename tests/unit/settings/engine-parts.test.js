import { test } from "node:test";
import assert from "node:assert/strict";
import { keepEngineParts } from "../../../src/settings/engine-parts.js";

test("only the wording of the engine in use stays on the page", () => {
  const left = new Set(["server", "browser"]);
  const parts = [...left].map((engine) => ({ dataset: { engine }, remove: () => left.delete(engine) }));
  keepEngineParts({ querySelectorAll: () => parts }, "browser");
  assert.deepEqual([...left], ["browser"]);
});
