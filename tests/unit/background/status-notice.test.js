import { test } from "node:test";
import assert from "node:assert/strict";
import { createStatusNotice } from "../../../src/background/status-notice.js";
import { APPLICATIONS_KEY, couldBeAbout, findFinished } from "../../../src/tools/applications.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const URL_1 = "https://www.linkedin.com/jobs/view/1";
const job = (more) => ({
  id: "a",
  title: "Backend Engineer",
  company: "Acme",
  url: URL_1,
  status: "applied",
  savedAt: "2026-01-01",
  ...more,
});
const COMPLETE = { status: "complete" };

function setup({ jobs = [job()], allowed = true, marked = false, taken = false, text = "", onSite = [] } = {}) {
  const calls = [];
  const tab = { id: 4, url: URL_1, title: "Backend Engineer | Acme | LinkedIn" };
  const page = { showPanel: "show", removeNotice: "remove", readText: "read" };
  const notice = createStatusNotice({
    chromeApi: {
      permissions: { contains: async () => allowed },
      tabs: { get: async () => tab },
      scripting: {
        executeScript: async ({ func, args }) => {
          calls.push([func, ...args]);
          if (func === "read") return [{ result: { text } }];
          return [{ result: func === "show" && taken ? false : undefined }];
        },
      },
    },
    page,
    storage: memoryStorage({ [APPLICATIONS_KEY]: jobs }),
    session: memoryStorage(),
    wait: async () => {},
    appliedCheck: {
      marked: async () => marked,
      appliedOnSite: async (tabId, url) => {
        calls.push(["looked", tabId, url]);
        return onSite.shift() ?? false;
      },
      reopen: async (id) => ({ ok: true, data: `reopen ${id}` }),
      unskip: async (id) => ({ ok: true, data: `unskip ${id}` }),
    },
  });
  const load = (change = COMPLETE) => notice.onUpdated(tab.id, change);
  const shown = () => calls.filter(([func]) => func === "show").map(([, state]) => state);
  return { notice, load, tab, calls, shown };
}

test("an applied job says so on its page", async () => {
  const { load, shown } = setup({ jobs: [job({ appliedAt: "2026-12-20T10:00:00Z" })] });
  assert.equal(await load(), true);
  assert.equal(shown()[0].title, "You already applied");
  assert.match(shown()[0].note, /^Backend Engineer at Acme, on .*20.*\.$/);
  assert.equal(shown()[0].undo, undefined);
});

test("skipped and closed jobs can be undone from there", async () => {
  const skippedAt = "2026-12-22T10:00:00Z";
  const skipped = setup({ jobs: [job({ status: "skipped", skippedAt, score: 42, missing: 5 })] });
  await skipped.load();
  assert.match(skipped.shown()[0].note, /^Not a match: 42 out of 100, 5 skills missing\. Skipped on /);
  assert.equal(skipped.shown()[0].undo, "Not skipped? Undo");
  assert.deepEqual(await skipped.notice.undo(4), { ok: true, data: "unskip a" });

  const closed = setup({ jobs: [job({ status: "closed", closedAt: "2026-12-24T10:00:00Z", closedSeen: true })] });
  await closed.load();
  assert.equal(closed.shown()[0].title, "This job is closed");
  assert.match(closed.shown()[0].note, /no longer accepts applications\. Parakh saw the closed notice on /);
  assert.deepEqual(await closed.notice.undo(4), { ok: true, data: "reopen a" });
});

test("a job only rated, or no access, or a page that is not the job, gets nothing", async () => {
  for (const options of [{ jobs: [job({ status: "skipped" })] }, { allowed: false }]) {
    const { load, shown, notice } = setup(options);
    assert.equal(await load(), false);
    assert.deepEqual(shown(), []);
    assert.equal((await notice.undo(4)).ok, false);
  }
  const other = setup();
  Object.assign(other.tab, { url: "https://news.test/", title: "News" });
  assert.equal(await other.load(), false);
  assert.deepEqual(other.calls, []); // the page was not even read
});

test("the page is read only to find the company the title leaves out", async () => {
  const there = setup({ text: "Acme is hiring" });
  Object.assign(there.tab, { url: "https://jobs.test/x", title: "Backend Engineer" });
  assert.equal(await there.load(), true);
  assert.deepEqual(there.calls[0], ["read"]);
  const elsewhere = setup({ text: "Globex is hiring" });
  Object.assign(elsewhere.tab, { url: "https://jobs.test/x", title: "Backend Engineer" });
  assert.equal(await elsewhere.load(), false);
});

test("it is drawn once per job, and again after a reload", async () => {
  const { load, shown } = setup();
  await load({ url: URL_1 });
  await load({ title: "x" });
  assert.equal(shown().length, 1);
  await load();
  assert.equal(shown().length, 2);
  assert.equal(await load({ favIconUrl: "x" }), false);
});

test("closed by the person, it stays away until the tab moves on", async () => {
  const { load, shown, notice, tab, calls } = setup();
  await load();
  await notice.dismiss(4);
  assert.equal(await load(), false);
  assert.equal(shown().length, 1);
  Object.assign(tab, { url: "https://news.test/", title: "News" });
  await load({ url: tab.url });
  assert.deepEqual(calls.at(-1), ["remove"]);
  await notice.dismiss(4); // nothing shown, nothing to keep
  Object.assign(tab, { url: URL_1, title: "Job" });
  await load({ url: tab.url });
  assert.equal(shown().length, 2);
});

test("it leaves a fresh Applied notice, and a box already in use", async () => {
  assert.equal(await setup({ marked: true }).load(), false);
  const busy = setup({ taken: true });
  assert.equal(await busy.load(), false);
  assert.equal((await busy.notice.undo(4)).ok, false);
});

test("LinkedIn's search page names its posting in the address", () => {
  const list = [job()];
  for (const url of [
    "https://www.linkedin.com/jobs/search/?currentJobId=1&keywords=x",
    "https://www.linkedin.com/jobs/collections/recommended/?start=0&currentJobId=1",
  ]) {
    assert.equal(couldBeAbout(list, { url, title: "Jobs | LinkedIn" }).length, 1);
    assert.equal(findFinished(list, { url })?.id, "a");
  }
  assert.deepEqual(couldBeAbout(list, { url: "https://www.linkedin.com/jobs/search/?currentJobId=12" }), []);
  assert.deepEqual(couldBeAbout(list, { url: "chrome://newtab" }), []);
});

test("a job only rated is looked at for the site's Applied button, twice if need be", async () => {
  const rated = setup({ jobs: [job({ status: "skipped" })] });
  await rated.load();
  const looked = () => rated.calls.filter(([func]) => func === "looked").length;
  assert.equal(looked(), 2);
  await rated.load({ title: "x" }); // not a finished load
  assert.equal(looked(), 2);
  const found = setup({ jobs: [job({ status: "skipped" })], onSite: [true] });
  await found.load();
  assert.equal(found.calls.filter(([func]) => func === "looked").length, 1);
});
