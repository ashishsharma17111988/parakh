// The most model calls one job review may make, set by the person in settings.
// The server enforces it, with the same numbers (server/parakh/review.py).

export const CALL_LIMIT_KEY = "reviewCallLimit";
export const CALL_LIMIT = Object.freeze({ least: 4, usual: 10, most: 20 });

// Empty goes back to the usual number.
export function parseCallLimit(text) {
  const entered = text.trim();
  const limit = entered === "" ? CALL_LIMIT.usual : Number(entered);
  if (Number.isInteger(limit) && limit >= CALL_LIMIT.least && limit <= CALL_LIMIT.most) return { ok: true, limit };
  return {
    ok: false,
    error: `Most AI calls for one job review must be a whole number from ${CALL_LIMIT.least} to ${CALL_LIMIT.most}.`,
  };
}

export const readCallLimit = async (storage) => (await storage.get(CALL_LIMIT_KEY)) ?? CALL_LIMIT.usual;

export const saveCallLimit = (storage, limit) => storage.set(CALL_LIMIT_KEY, limit);
