// Asks the server to word a resume line. Only a skill that a saved job was found
// to be missing is accepted, so pages cannot use this for anything else.

import { fail } from "../tools/result.js";
import { MAX_DONE_CHARS, MIN_DONE_CHARS } from "../tools/resume-lines.js";
import { modelField } from "../tools/model-choice.js";
import { listApplications } from "../tools/applications.js";
import { saveSkillNote } from "../tools/skill-notes.js";

export function createSuggestLine({ storage, server, clock, keepAlive = () => () => {} }) {
  return async function suggestLine({ jobId, skill, done }) {
    const job = (await listApplications(storage)).find((entry) => entry.id === jobId);
    if (!job?.missingSkills?.some((item) => item.skill === skill)) return fail("Review the job again first.");
    const text = typeof done === "string" ? done.trim() : "";
    if (text.length < MIN_DONE_CHARS || text.length > MAX_DONE_CHARS) {
      return fail(`Say what you did in one or two sentences, ${MIN_DONE_CHARS} to ${MAX_DONE_CHARS} characters.`);
    }
    // Saved before the call, so the words are kept even if no line comes back.
    await saveSkillNote(storage, { skill, done: text, savedAt: clock.now().toISOString() });
    // The browser engine calls the model from here, which can outlast an idle worker.
    const stopKeepAlive = keepAlive();
    try {
      return { ok: true, data: await server.suggest({ skill, done: text, ...(await modelField(storage)) }) };
    } catch (error) {
      return fail(error.message);
    } finally {
      stopKeepAlive();
    }
  };
}
