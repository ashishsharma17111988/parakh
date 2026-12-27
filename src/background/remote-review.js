// Runs one review on the server: hands over the page and profile, then asks for
// progress until it ends, passing each new event on as it appears.

import { readCallLimit } from "../tools/call-limit.js";
import { modelField } from "../tools/model-choice.js";
import { readProfile } from "../tools/profile.js";
import { quickCheck } from "../tools/quick-check.js";

export const POLL_MS = 1000;
const UNFINISHED = new Set(["queued", "running"]);
const MAX_TITLE = 500; // the server's limits
const MAX_URL = 2000;
const MAX_SKILL = 60;
const MAX_SPOTTED = 100;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createRemoteReview({ server, storage, sleep = wait }) {
  return async function runReview({ page, onStep, signal }) {
    // Only what the agent compares. The LinkedIn address stays here.
    const profile = await readProfile(storage);
    const { resumeText, linkedinText, skills, preferences } = profile;
    const { title, url, text } = page.data;
    const { found, missing } = quickCheck(page.data, profile);
    // So the review never shows fewer skills than the free check did.
    const spotted = [...found, ...missing].filter((name) => name.length <= MAX_SKILL).slice(0, MAX_SPOTTED);
    try {
      const { id } = await server.add({
        page: { title: title.slice(0, MAX_TITLE), url: url.slice(0, MAX_URL), text, spotted },
        profile: { resumeText, linkedinText, skills, preferences },
        maxCalls: await readCallLimit(storage),
        ...(await modelField(storage)),
      });
      let seen = 0;
      while (!signal.aborted) {
        const job = await server.get(id);
        if (signal.aborted) break;
        for (const event of job.events.slice(seen)) onStep(event);
        seen = job.events.length;
        if (!UNFINISHED.has(job.status)) return { status: job.status, error: job.error };
        await sleep(POLL_MS);
      }
      await server.cancel(id).catch(() => {}); // it may have just finished
      return { status: "cancelled" };
    } catch (error) {
      return { status: "error", error: error.message };
    }
  };
}
