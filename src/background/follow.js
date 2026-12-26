// Goes with the person when a job they reviewed opens the company's website in
// a new tab. Off unless they granted access to all websites in settings, and
// even then it only acts on a tab opened from a reviewed job (ADR 0017).

import { cleanUrl, listApplications, setStatus } from "../tools/applications.js";

export const FOLLOW_ORIGINS = ["http://*/*", "https://*/*"];
export const FOLLOWED_KEY = "followed"; // session: { tabId: { jobId, from, shown } }

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const has = (text, part) =>
  Boolean(part) &&
  String(text ?? "")
    .toLowerCase()
    .includes(part.toLowerCase());

export function createFollow({ chromeApi, page, storage, session, fillForm, appliedCheck }) {
  const permitted = () => chromeApi.permissions.contains({ origins: FOLLOW_ORIGINS });
  const read = async () => (await session.get(FOLLOWED_KEY)) ?? {};
  const write = (followed) => session.set(FOLLOWED_KEY, followed);

  // One event at a time: a new tab can finish loading before it is noted.
  let last = Promise.resolve();
  const inTurn = (work) => (last = last.then(work).catch(() => false)); // locked, or a page Chrome keeps closed

  // The reviewed job the opener tab was showing.
  async function jobOn({ url, title }) {
    const jobs = await listApplications(storage);
    return (
      jobs.find((job) => job.url && job.url === cleanUrl(url)) ??
      jobs.find((job) => has(title, job.title) && has(title, job.company))
    );
  }

  async function note(tab) {
    if (tab.openerTabId === undefined || !(await permitted())) return;
    const followed = await read();
    let entry = followed[tab.openerTabId]; // a tab opened from a followed tab stays on the job
    if (!entry) {
      const opener = await chromeApi.tabs.get(tab.openerTabId);
      const job = await jobOn(opener);
      if (!job) return;
      entry = { jobId: job.id, from: hostOf(opener.url) };
    }
    await write({ ...followed, [tab.id]: { ...entry, shown: false } });
  }

  async function arrive(tabId) {
    const followed = await read();
    const entry = followed[tabId];
    if (!entry || entry.shown || !(await permitted())) return false;
    const host = hostOf((await chromeApi.tabs.get(tabId)).url);
    // A redirect page on the job site itself is not the company yet.
    if (!host || host === entry.from) return false;
    const job = (await listApplications(storage)).find((one) => one.id === entry.jobId);
    if (!job) return false;

    const at = job.company ? `${job.company} · ` : "";
    let state = { mode: "follow", title: `Applying: ${job.title}`, note: `${at}opened from ${entry.from}` };
    if (job.status === "applied") {
      const named = job.company ? `${job.title} at ${job.company}` : job.title;
      state = { mode: "follow", title: "You already applied to this job", note: named, done: true };
    } else if (await appliedCheck.closed(tabId, job.id)) {
      await write({ ...followed, [tabId]: { ...entry, shown: true } });
      return true;
    } else {
      await setStatus(storage, job.id, "applying");
      await appliedCheck.watch(tabId, job.id);
      await fillForm.watch(tabId); // later pages of this website get the Fill button
    }
    const [injection] = await chromeApi.scripting.executeScript({
      target: { tabId },
      func: page.showPanel,
      args: [state],
    });
    await write({ ...followed, [tabId]: { ...entry, shown: true } });
    return injection !== undefined;
  }

  return {
    onCreated: (tab) => inTurn(() => note(tab)),
    // True when this page got the notice.
    onUpdated: (tabId, change) => inTurn(async () => change.status === "complete" && arrive(tabId)),
  };
}
