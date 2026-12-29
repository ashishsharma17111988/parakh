import { test } from "node:test";
import assert from "node:assert/strict";
import { askToFollow } from "../../../src/ui/follow-view.js";

test("asks to read all websites and shows the answer on the switch", async () => {
  const box = { checked: false };
  globalThis.document = { getElementById: () => box };
  const asked = [];
  const answer = (granted) => ({ permissions: { request: async (wanted) => (asked.push(wanted), granted) } });
  await askToFollow(answer(true));
  assert.equal(box.checked, true);
  await askToFollow(answer(false));
  assert.equal(box.checked, false);
  assert.deepEqual(asked[0], { origins: ["http://*/*", "https://*/*"] });
});
