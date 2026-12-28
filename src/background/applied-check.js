// Finds out whether an application marked as applying went out. In a tab the
// person used Parakh on, a page that says it was received marks the job
// applied, with an Undo. When Parakh cannot tell, the popup asks. It only sees
// pages Chrome already lets it into, and only a yes or no leaves the page.

import { activeTabId, inject, liftOverPopups } from "../ports/inject.js";
import { findFinished, jobAt, jobName, listApplications, setStatus, updateApplication } from "../tools/applications.js";

export const WATCH_KEY = "appliedWatch"; // session: { tabs, notYet, undo }

// Many career sites fill the page in after it has loaded, so it is read again
// after each of these waits.
const LOOK_AGAIN_MS = [1500, 2500, 4000];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function createAppliedCheck({ chromeApi, page, storage, session, clock, readPage, wait = sleep }) {
  const read = async () => ({ tabs: {}, notYet: [], undo: null, ...(await session.get(WATCH_KEY)) });
  const write = (watch) => session.set(WATCH_KEY, watch);

  const run = (tabId, func, args) => inject(chromeApi, { tabId }, func, args);

  // The jobs still at applying, the one Apply was last pressed for first.
  async function waiting(skip = []) {
    const since = (job) => job.applyingSince ?? job.savedAt;
    const applying = (await listApplications(storage)).filter(
      (job) => job.status === "applying" && !skip.includes(job.id),
    );
    return applying.sort((a, b) => since(b).localeCompare(since(a)));
  }

  async function watchTab(tabId, jobId) {
    const watch = await read();
    await write({
      ...watch,
      tabs: { ...watch.tabs, [tabId]: jobId },
      notYet: watch.notYet.filter((id) => id !== jobId),
    });
  }

  async function settle(tabId, job, status, panel) {
    // The page may not name the job any more, so a closed one is known by its address.
    const url = status === "closed" ? (await chromeApi.tabs.get(tabId)).url : undefined;
    await setStatus(storage, job.id, status, { now: clock.now(), seen: true, url });
    const watch = await read();
    const tabs = { ...watch.tabs };
    delete tabs[tabId];
    await write({ ...watch, tabs, undo: { tabId, id: job.id, status: job.status } });
    await liftOverPopups(chromeApi, tabId);
    await run(tabId, page.showPanel, [panel]);
    return true;
  }

  const jobById = async (id) => (await listApplications(storage)).find((job) => job.id === id);

  async function closed(tabId, jobId) {
    const job = await jobById(jobId);
    if (!job || job.status === "applied" || (await run(tabId, page.showsClosed)) !== true) return false;
    const note = `${jobName(job)} no longer accepts applications. Marked Closed in your tracker.`;
    return settle(tabId, job, "closed", { mode: "closed", note });
  }

  async function outcome(tabId, jobId) {
    try {
      if (await closed(tabId, jobId)) return true;
      const job = await jobById(jobId);
      if (job?.status !== "applying") return false;
      if ((await run(tabId, page.showsConfirmation, [job.title])) !== true) return false;
      const note = `This page says your application for ${jobName(job)} was received.`;
      return await settle(tabId, job, "applied", { mode: "applied", note });
    } catch {
      return false; // another website, or Parakh is locked: the popup will ask
    }
  }

  // Does the site's own page show an "Applied" button?
  async function saysApplied(tabId) {
    try {
      return (await run(tabId, page.showsAppliedButton)) === true;
    } catch {
      return false; // a page the browser keeps closed
    }
  }

  // Marks the tracked job for this posting, with no date, since when is not known.
  async function markApplied(url) {
    const job = jobAt(await listApplications(storage), url);
    if (job && job.status !== "applied")
      await updateApplication(storage, { id: job.id }, { status: "applied", skippedAt: undefined });
  }

  async function appliedOnSite(tabId, url) {
    if (!(await saysApplied(tabId))) return false;
    await markApplied(url);
    return true;
  }

  // Only the latest load of a tab is looked at again.
  const looking = new Map();
  async function lookAgain(tabId) {
    const turn = Symbol();
    looking.set(tabId, turn);
    for (const ms of LOOK_AGAIN_MS) {
      await wait(ms);
      const jobId = (await read()).tabs[tabId];
      if (!jobId || looking.get(tabId) !== turn) return;
      if (await outcome(tabId, jobId)) return;
    }
  }

  return {
    closed,
    appliedOnSite,
    watch: watchTab,

    // Did Parakh just mark this job in this tab, with an Undo still on the page?
    async marked(tabId, jobId) {
      const { undo } = await read();
      return undo?.tabId === tabId && undo.id === jobId;
    },

    // Apply was pressed on the page in front.
    async started(jobId) {
      await updateApplication(storage, { id: jobId }, { applyingSince: clock.now().toISOString() });
      await watchTab(await activeTabId(chromeApi), jobId);
    },

    async follow(tabId) {
      const [job] = await waiting();
      if (job && !(await read()).tabs[tabId]) await watchTab(tabId, job.id);
    },

    lookAgain,

    // True when the new page already showed how the application ended. If not,
    // it is looked at again without holding up the caller.
    async onUpdated(tabId, change) {
      if (change.status !== "complete") return false;
      const jobId = (await read()).tabs[tabId];
      if (!jobId) return false;
      if (await outcome(tabId, jobId)) return true;
      void lookAgain(tabId).catch(() => {});
      return false;
    },

    async undo(tabId) {
      const watch = await read();
      if (watch.undo?.tabId !== tabId) return { ok: false, error: "There is nothing to undo on this page." };
      await setStatus(storage, watch.undo.id, watch.undo.status);
      await write({ ...watch, undo: null, notYet: [...watch.notYet, watch.undo.id] });
      return { ok: true };
    },

    // Is the job on the page in front already applied to, closed, or skipped by
    // the person? The site's "Applied" button counts for a job not tracked too.
    async here() {
      const none = { ok: true, data: { job: null } };
      const onSite = await saysApplied(await activeTabId(chromeApi));
      const finished = (job) => job.status === "applied" || job.status === "closed" || job.skippedAt;
      if (!onSite && !(await listApplications(storage)).some(finished)) return none;
      const front = await readPage();
      if (!front.ok) return none;
      if (onSite) await markApplied(front.data.url);
      const list = await listApplications(storage);
      let job = findFinished(list, front.data);
      // A job the tracker does not hold is named by its page.
      if (onSite && job?.status !== "applied")
        job = jobAt(list, front.data.url) ?? { title: front.data.title, company: "", status: "applied" };
      const found = job && {
        id: job.id,
        title: job.title,
        company: job.company,
        status: job.status,
        appliedAt: job.appliedAt ?? null,
        closedAt: job.closedAt ?? null,
        closedSeen: job.closedSeen === true,
        ...(job.status === "skipped" && { skippedAt: job.skippedAt, score: job.score, missing: job.missing }),
      };
      return { ok: true, data: { job: found } };
    },

    // "Not closed? Undo" on the popup's notice. The job goes back to merely rated.
    async reopen(jobId) {
      if ((await jobById(jobId))?.status !== "closed") return { ok: false, error: "This job is not marked closed." };
      await setStatus(storage, jobId, "skipped");
      return { ok: true };
    },

    async unskip(jobId) {
      if (!(await jobById(jobId))?.skippedAt) return { ok: false, error: "This job is not one you skipped." };
      await setStatus(storage, jobId, "skipped");
      return { ok: true };
    },

    async pending() {
      const jobs = (await waiting((await read()).notYet)).map(({ id, title, company }) => ({ id, title, company }));
      return { ok: true, data: { jobs } };
    },

    // "Not yet" is not asked again until the browser restarts or Apply is pressed again.
    async answer(jobId, applied) {
      if (applied) await setStatus(storage, jobId, "applied");
      else {
        const watch = await read();
        await write({ ...watch, notYet: [...watch.notYet, jobId] });
      }
      return { ok: true };
    },
  };
}
