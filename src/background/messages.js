// Pure message handling for the service worker. The worker wires this to
// chrome.runtime.onMessage; keeping the rules here makes them unit testable.

export const ACTIONS = Object.freeze({ PING: "ping" });

const allowedList = Object.values(ACTIONS).join(", ");

export function handleMessage(message, sender, selfId) {
  if (!sender || sender.id !== selfId) {
    return { ok: false, error: "Message rejected: it did not come from this extension." };
  }
  if (message === null || typeof message !== "object") {
    return { ok: false, error: `Message must be an object with an action field. Allowed actions: ${allowedList}.` };
  }
  switch (message.action) {
    case ACTIONS.PING:
      return { ok: true, data: { pong: true } };
    default:
      return {
        ok: false,
        error: `Unknown action "${String(message.action).slice(0, 40)}". Allowed actions: ${allowedList}.`,
      };
  }
}
