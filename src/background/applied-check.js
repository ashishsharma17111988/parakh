// Finds out whether an application marked as applying went out. In a tab the
// person used Parakh on, a page that says it was received marks the job
// applied, with an Undo. When Parakh cannot tell, the popup asks. It only sees
// pages Chrome already lets it into, and only a yes or no leaves the page.

import { findFinished, listApplications, setStatus, updateApplication } from "../tools/applications.js";

export const WATCH_KEY = "appliedWatch"; // session: { tabs, notYet, undo }

// Many career sites fill the page in after it has loaded, so it is read again
// after each of these waits.
const LOOK_AGAIN_MS = [1500, 2500, 4000];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function createAppliedCheck({ chromeApi, page, storage, session, clock, readPage, wait = sleep }) {
  const read = async () => ({ tabs: {}, notYet: [], undo: null, ...(await session.get(WATCH_KEY)) });
  const write = (watch) => session.set(WATCH_KEY, watch);

  async function inject(tabId, func, args = []) {
    const [injection] = await chromeApi.scripting.executeScript({ target: { tabId }, func, args });
    return injection?.result;
  }
  const activeTab = async () => (await chromeApi.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;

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

  // Marks the job, stops watching the tab and offers Undo on the page.
  async function settle(tabId, job, status, panel) {
    // The page may not name the job any more, so a closed one is known by its address.
    const url = status === "closed" ? (await chromeApi.tabs.get(tabId)).url : undefined;
    await setStatus(storage, job.id, status, { now: clock.now(), seen: true, url });
    const watch = await read();
    const tabs = { ...watch.tabs };
    delete tabs[tabId];
    await write({ ...watch, tabs, undo: { tabId, id: job.id, status: job.status } });
    await inject(tabId, page.showPanel, [panel]);
    return true;
  }

  const named = ({ title, company }) => (company ? `${title} at ${company}` : title);
  const jobById = async (id) => (await listApplications(storage)).find((job) => job.id === id);

  // True when the page says the job takes no more applications.
  async function closed(tabId, jobId) {
    const job = await jobById(jobId);
    if (!job || job.status === "applied" || (await inject(tabId, page.showsClosed)) !== true) return false;
    const note = `${named(job)} no longer accepts applications. Marked Closed in your tracker.`;
    return settle(tabId, job, "closed", { mode: "closed", note });
  }

  // Does the page show how the application for this job ended: received, or the
  // job no longer open?
  async function outcome(tabId, jobId) {
    try {
      if (await closed(tabId, jobId)) return true;
      if ((await inject(tabId, page.showsConfirmation)) !== true) return false;
      const job = await jobById(jobId);
      if (job?.status !== "applying") return false;
      const note = `This page says your application for ${named(job)} was received.`;
      return await settle(tabId, job, "applied", { mode: "applied", note });
    } catch {
      return false; // another website, or Parakh is locked: the popup will ask
    }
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
    watch: watchTab,

    // Apply was pressed on the page in front.
    async started(jobId) {
      await updateApplication(storage, { id: jobId }, { applyingSince: clock.now().toISOString() });
      await watchTab(await activeTab(), jobId);
    },

    // A form is being filled in this tab.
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
    // the person? The page is read only when there is such a job it could be.
    async here() {
      const list = await listApplications(storage);
      if (!list.some((job) => job.status === "applied" || job.status === "closed" || job.skippedAt))
        return { ok: true, data: { job: null } };
      const front = await readPage();
      const job = front.ok ? findFinished(list, front.data) : null;
      const found = job && {
        id: job.id,
        title: job.title,
        company: job.company,
        status: job.status,
        appliedAt: job.appliedAt ?? null,
        closedAt: job.closedAt ?? null,
        closedSeen: job.closedSeen === true,
        ...(job.skippedAt && { skippedAt: job.skippedAt, score: job.score, missing: job.missing }),
      };
      return { ok: true, data: { job: found } };
    },

    // "Not closed? Undo" on the popup's notice. The job goes back to merely rated.
    async reopen(jobId) {
      if ((await jobById(jobId))?.status !== "closed") return { ok: false, error: "This job is not marked closed." };
      await setStatus(storage, jobId, "skipped");
      return { ok: true };
    },

    // "Unskip": the job goes back to merely rated.
    async unskip(jobId) {
      if (!(await jobById(jobId))?.skippedAt) return { ok: false, error: "This job is not one you skipped." };
      await setStatus(storage, jobId, "skipped");
      return { ok: true };
    },

    // The jobs the popup asks about.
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
