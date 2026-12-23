// Asks the server to word a resume line. Only skills the latest review found
// missing are accepted, so the popup cannot use this for anything else.

export const MIN_DONE_CHARS = 10;
export const MAX_DONE_CHARS = 500;

const fail = (error) => ({ ok: false, error });

export function createSuggestLine({ currentRun, server }) {
  return async function suggestLine({ skill, done }) {
    const run = await currentRun();
    if (!run?.card.match?.missing.some((item) => item.skill === skill)) return fail("Review the job again first.");
    const text = typeof done === "string" ? done.trim() : "";
    if (text.length < MIN_DONE_CHARS || text.length > MAX_DONE_CHARS) {
      return fail(`Say what you did in one or two sentences, ${MIN_DONE_CHARS} to ${MAX_DONE_CHARS} characters.`);
    }
    try {
      return { ok: true, data: await server.suggest({ skill, done: text }) };
    } catch (error) {
      return fail(error.message);
    }
  };
}
