// Says on a job's own page that the person applied to it, skipped it or that it
// is closed, without being asked. Only with access to all websites (ADR 0026).
// A page is read only when its address or title already points at such a job.

import { inject } from "../ports/inject.js";
import { couldBeAbout, findFinished, jobAt, jobName, listApplications } from "../tools/applications.js";
import { closedWhy, skippedWhy } from "../tools/job-words.js";
import { fail } from "../tools/result.js";
import { shortDate } from "../ui/dates.js";
import { FOLLOW_ORIGINS } from "./follow.js";

export const NOTICE_KEY = "statusNotice"; // session: { tabId: { jobId, dismissed } }

function noticeFor(job) {
  const mode = "status";
  if (job.status === "applied") {
    const when = job.appliedAt ? `, on ${shortDate(job.appliedAt)}` : "";
    return { mode, title: "You already applied", note: `${jobName(job)}${when}.` };
  }
  if (job.status === "closed") {
    const note = `${jobName(job)} no longer accepts applications. ${closedWhy(job)}`.trim();
    return { mode, title: "This job is closed", note, undo: "Not closed? Undo" };
  }
  return { mode, title: "You skipped this job", note: skippedWhy(job), undo: "Not skipped? Undo" };
}

// Many sites draw their buttons after the page has loaded.
const LOOK_AGAIN_MS = 2000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function createStatusNotice({ chromeApi, page, storage, session, appliedCheck, wait = sleep }) {
  const read = async () => (await session.get(NOTICE_KEY)) ?? {};
  const write = (shown) => session.set(NOTICE_KEY, shown);
  const keep = async (tabId, entry) => {
    const shown = { ...(await read()), [tabId]: entry };
    if (!entry) delete shown[tabId];
    await write(shown);
  };
  const run = (tabId, func, args) => inject(chromeApi, { tabId }, func, args);

  // One event at a time: a tab reports its address, title and load separately.
  let last = Promise.resolve();
  const inTurn = (work) => (last = last.then(work).catch(() => false)); // locked, or a page Chrome keeps closed

  // A job checked here before, which the site now shows as applied to.
  async function appliedNow(tab, loaded) {
    const job = jobAt(await listApplications(storage), tab.url);
    if (!loaded || !job || job.status === "applied") return;
    if (await appliedCheck.appliedOnSite(tab.id, tab.url)) return;
    await wait(LOOK_AGAIN_MS);
    await appliedCheck.appliedOnSite(tab.id, tab.url);
  }

  async function finishedJob(tab) {
    const maybe = couldBeAbout(await listApplications(storage), tab);
    if (maybe.length === 0) return null;
    // The company may be named only on the page itself.
    return findFinished(maybe, tab) ?? findFinished(maybe, { ...tab, text: (await run(tab.id, page.readText))?.text });
  }

  async function look(tabId, loaded) {
    if (!(await chromeApi.permissions.contains({ origins: FOLLOW_ORIGINS }))) return false;
    const tab = await chromeApi.tabs.get(tabId);
    await appliedNow(tab, loaded);
    const job = await finishedJob(tab);
    const seen = (await read())[tabId];
    if (!job) {
      // The site moved on to another job without loading a new page.
      if (seen) {
        await run(tabId, page.removeNotice);
        await keep(tabId, null);
      }
      return false;
    }
    if (seen?.jobId === job.id && (seen.dismissed || !loaded)) return !seen.dismissed;
    // "Marked as Applied" with its Undo stays.
    if (await appliedCheck.marked(tabId, job.id)) return false;
    if ((await run(tabId, page.showPanel, [noticeFor(job)])) === false) return false;
    await keep(tabId, { jobId: job.id });
    return true;
  }

  return {
    async onUpdated(tabId, change) {
      const loaded = change.status === "complete";
      if (!loaded && !change.url && !change.title) return false;
      return inTurn(() => look(tabId, loaded));
    },

    async undo(tabId) {
      const jobId = (await read())[tabId]?.jobId;
      const job = (await listApplications(storage)).find((one) => one.id === jobId);
      if (job?.status === "closed") return appliedCheck.reopen(job.id);
      if (job?.skippedAt) return appliedCheck.unskip(job.id);
      return fail("There is nothing to undo on this page.");
    },

    // Closed with its X, so it stays away while the tab shows this job.
    async dismiss(tabId) {
      const entry = (await read())[tabId];
      if (entry) await keep(tabId, { ...entry, dismissed: true });
    },
  };
}
