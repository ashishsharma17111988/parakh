// The follow card at the top of the popup. It offers following once, then stays
// as the way to stop. The permission itself is the setting.

import { FOLLOW_ORIGINS } from "../background/follow.js";

export const DISMISSED_KEY = "followOfferDismissed";

export function followCardState({ allowed, dismissed }) {
  if (allowed) return "on";
  return dismissed ? "hidden" : "offer";
}

export async function createFollowCard({ card, text, action, dismiss, permissions, store }) {
  let state = "hidden";
  const show = async () => {
    const allowed = await permissions.contains({ origins: FOLLOW_ORIGINS });
    const dismissed = Boolean((await store.get(DISMISSED_KEY))[DISMISSED_KEY]);
    state = followCardState({ allowed, dismissed });
    const on = state === "on";
    card.hidden = state === "hidden";
    text.textContent = on ? "Parakh follows you to company sites" : "Parakh stays on this tab.";
    action.textContent = on ? "Stop following" : "Follow me across tabs";
    action.className = on ? "secondary" : "primary";
    dismiss.hidden = on;
  };
  // The browser shows its prompt only while the click is being handled, so ask first.
  action.addEventListener("click", async () => {
    const change = state === "on" ? permissions.remove : permissions.request;
    await change.call(permissions, { origins: FOLLOW_ORIGINS });
    await show();
  });
  dismiss.addEventListener("click", async () => {
    await store.set({ [DISMISSED_KEY]: true });
    await show();
  });
  await show();
}
