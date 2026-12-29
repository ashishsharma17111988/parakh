// The "Follow me" switch. The permission itself is the
// setting, so the browser's own record can never disagree with the switch.

import { FOLLOW_ORIGINS } from "../background/follow.js";

// Asked once, when the passphrase is created, so Follow me is on unless the
// person says no. It has to be called while their click is still being handled.
export async function askToFollow({ permissions = chrome.permissions } = {}) {
  const granted = await permissions.request({ origins: FOLLOW_ORIGINS });
  document.getElementById("follow").checked = granted;
}

export async function createFollowView({ permissions = chrome.permissions } = {}) {
  const box = document.getElementById("follow");
  const show = async () => (box.checked = await permissions.contains({ origins: FOLLOW_ORIGINS }));
  // The browser shows its prompt only while the click is being handled, so ask first.
  box.addEventListener("change", async () => {
    await (box.checked ? permissions.request : permissions.remove).call(permissions, { origins: FOLLOW_ORIGINS });
    await show();
  });
  await show();
}
