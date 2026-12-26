// Finds out whether an application marked as applying went out. In a tab the
// person used Parakh on, a page that says it was received marks the job
// applied, with an Undo. When Parakh cannot tell, the popup asks. It only sees
// pages Chrome already lets it into, and only a yes or no leaves the page.

import { listApplications, setStatus, updateApplication } from "../tools/applications.js";

export const WATCH_KEY = "appliedWatch"; // session: { tabs, notYet, undo }

export function createAppliedCheck({ chromeApi, page, storage, session, clock }) {
  const read = async () => ({ tabs: {}, notYet: [], undo: null, ...(await session.get(WATCH_KEY)) });
  const write = (watch) => session.set(WATCH_KEY, watch);

  async function inject(tabId, func, args = []) {
    const [injection] = await chromeApi.scripting.executeScript({ target: { tabId }, func, args });
    return injection?.result;
  }
  const activeTab = async () => (await chromeApi.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;

  // The job Apply was pressed for last, and not yet sent.
  async function latest(skip = []) {
    const since = (job) => job.applyingSince ?? job.savedAt;
    const applying = (await listApplications(storage)).filter(
      (job) => job.status === "applying" && !skip.includes(job.id),
    );
    return applying.sort((a, b) => since(b).localeCompare(since(a)))[0] ?? null;
  }

  async function watchTab(tabId, jobId) {
    const watch = await read();
    await write({
      ...watch,
      tabs: { ...watch.tabs, [tabId]: jobId },
      notYet: watch.notYet.filter((id) => id !== jobId),
    });
  }

  return {
    // Apply was pressed on the page in front.
    async started(jobId) {
      await updateApplication(storage, { id: jobId }, { applyingSince: clock.now().toISOString() });
      await watchTab(await activeTab(), jobId);
    },

    // A form is being filled in this tab.
    async follow(tabId) {
      const job = await latest();
      if (job && !(await read()).tabs[tabId]) await watchTab(tabId, job.id);
    },

    // True when the new page showed the application was received.
    async onUpdated(tabId, change) {
      if (change.status !== "complete") return false;
      const watch = await read();
      const jobId = watch.tabs[tabId];
      if (!jobId) return false;
      try {
        if ((await inject(tabId, page.showsConfirmation)) !== true) return false;
        const job = (await listApplications(storage)).find((one) => one.id === jobId);
        if (job?.status !== "applying") return false;
        await setStatus(storage, jobId, "applied");
        const { [tabId]: done, ...tabs } = watch.tabs;
        await write({ ...watch, tabs, undo: { tabId, id: done } });
        const at = job.company ? ` at ${job.company}` : "";
        const note = `This page says your application for ${job.title}${at} was received.`;
        await inject(tabId, page.showPanel, [{ mode: "applied", note }]);
        return true;
      } catch {
        return false; // another website, or Parakh is locked: the popup will ask
      }
    },

    async undo(tabId) {
      const watch = await read();
      if (watch.undo?.tabId !== tabId) return { ok: false, error: "There is nothing to undo on this page." };
      await setStatus(storage, watch.undo.id, "applying");
      await write({ ...watch, undo: null, notYet: [...watch.notYet, watch.undo.id] });
      return { ok: true };
    },

    // The question for the popup, or null.
    async pending() {
      const job = await latest((await read()).notYet);
      return { ok: true, data: { job: job && { id: job.id, title: job.title, company: job.company } } };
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
