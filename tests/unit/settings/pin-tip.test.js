import { test } from "node:test";
import assert from "node:assert/strict";
import { showPinTip } from "../../../src/settings/pin-tip.js";

test("the tip shows only while Parakh is not pinned", async () => {
  let listener;
  const action = { getUserSettings: async () => ({ isOnToolbar: false }), onUserSettingsChanged: { addListener: (f) => (listener = f) } };
  const host = { hidden: true };
  await showPinTip(host, action);
  assert.equal(host.hidden, false);
  listener({ isOnToolbar: true });
  assert.equal(host.hidden, true);
  await showPinTip(host, { getUserSettings: async () => ({ isOnToolbar: true }) });
  assert.equal(host.hidden, true);
});
