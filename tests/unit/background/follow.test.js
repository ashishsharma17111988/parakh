import { test } from "node:test";
import assert from "node:assert/strict";
import { createFollow } from "../../../src/background/follow.js";
import { APPLICATIONS_KEY, findFinished, listApplications } from "../../../src/tools/applications.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const JOB_URL = "https://www.linkedin.com/jobs/view/1";
const job = (more = {}) => ({
  id: "a",
  title: "Backend Engineer",
  company: "Acme",
  url: JOB_URL,
  status: "skipped",
  score: 80,
  savedAt: "2026-01-01",
  ...more,
});

function setup({ allowed = true, status, pageClosed = false, opener = { url: JOB_URL, title: "Job" } } = {}) {
  const panels = [];
  const watched = [];
  const tabs = { 1: opener, 2: { url: "https://careers.acme.test/apply" } };
  const time = { now: 0 };
  const storage = memoryStorage({ [APPLICATIONS_KEY]: [job(status ? { status } : {})] });
  const follow = createFollow({
    clock: { now: () => new Date(time.now) },
    chromeApi: {
      permissions: { contains: async () => allowed },
      tabs: { get: async (id) => tabs[id] },
      scripting: { executeScript: async ({ args }) => (panels.push(args[0]), [{}]) },
    },
    page: { showPanel: () => {} },
    storage,
    session: memoryStorage(),
    fillForm: { watch: async (tab) => watched.push(`fill ${tab}`) },
    appliedCheck: {
      watch: async (tab, id) => watched.push(`applied ${tab} ${id}`),
      closed: async () => pageClosed,
      lookAgain: async () => {},
    },
  });
  const open = async (id = 2, openerTabId = 1) => {
    follow.onCreated({ id, openerTabId }); // not awaited: the page can load first
    return follow.onUpdated(id, { status: "complete" });
  };
  const statusNow = async () => (await listApplications(storage))[0].status;
  return { follow, open, panels, watched, tabs, statusNow, time };
}

test("a company tab opened from a reviewed job shows the job and marks it applying", async () => {
  const { follow, open, panels, watched, tabs, statusNow } = setup();
  assert.equal(await open(), true);
  assert.deepEqual(panels[0], {
    mode: "follow",
    title: "Applying: Backend Engineer",
    note: "Acme · opened from linkedin.com",
  });
  assert.deepEqual(watched, ["applied 2 a", "fill 2"]);
  assert.equal(await statusNow(), "applying");
  assert.equal(await follow.onUpdated(2, { status: "complete" }), false); // once
  tabs[3] = { url: "https://apply.acme.test/form" };
  assert.equal(await open(3, 2), true); // and from that tab onwards
});

test("nothing happens with the switch off, on the job site itself, or from another page", async () => {
  assert.equal(await setup({ allowed: false }).open(), false);
  const other = setup({ opener: { url: "https://news.test/", title: "News" } });
  assert.equal(await other.open(), false);
  const same = setup();
  same.tabs[2] = { url: "https://www.linkedin.com/company/acme" };
  assert.equal(await same.open(), false);
  assert.equal(await same.statusNow(), "skipped");
  assert.equal(await setup().follow.onUpdated(5, { status: "complete" }), false);
  const typed = setup(); // a tab the person opened themselves has no opener
  typed.follow.onCreated({ id: 2 });
  assert.equal(await typed.follow.onUpdated(2, { status: "complete" }), false);
});

test("a job already applied says so, and one is recognised by its title when the address moved", async () => {
  const done = setup({ status: "applied", opener: { url: "https://x.test/", title: "Backend Engineer | Acme" } });
  assert.equal(await done.open(), true);
  assert.equal(done.panels[0].title, "You already applied to this job");
  assert.deepEqual(done.watched, []);
  assert.equal(await done.statusNow(), "applied");
});

test("an applied job is found by address, or by title and company at the top of a page", () => {
  const list = [job({ status: "applied" })];
  assert.equal(findFinished(list, { url: `${JOB_URL}#x`, title: "", text: "" }).id, "a");
  assert.equal(
    findFinished(list, { url: "https://y.test/", title: "Careers", text: "Backend engineer at ACME" }).id,
    "a",
  );
  assert.equal(findFinished(list, { url: "https://y.test/", title: "Backend Engineer", text: "Globex" }), null);
  assert.equal(findFinished([job()], { url: JOB_URL }), null);
  assert.equal(findFinished([job({ status: "closed" })], { url: JOB_URL }).status, "closed");
});

test("a company page saying the job is closed is not marked applying", async () => {
  const { open, watched, statusNow } = setup({ pageClosed: true });
  assert.equal(await open(), true);
  assert.deepEqual(watched, []);
  assert.equal(await statusNow(), "skipped"); // the applied check marks it closed
});

test("an empty tab is followed only if its site sends it on at once", async () => {
  for (const [wait, followed] of [
    [100, true],
    [20_000, false],
  ]) {
    const { follow, tabs, time } = setup();
    tabs[2] = {};
    follow.onCreated({ id: 2, openerTabId: 1 });
    assert.equal(await follow.onUpdated(2, { status: "complete" }), false);
    time.now += wait;
    tabs[2] = { url: "https://careers.acme.test/apply" };
    assert.equal(await follow.onUpdated(2, { status: "complete" }), followed);
  }
});

test("a followed tab showing another reviewed job moves on to it", async () => {
  const next = setup();
  await next.open();
  next.tabs[2] = { url: JOB_URL };
  next.tabs[3] = { url: "https://careers.acme.test/apply" };
  assert.equal(await next.open(3, 2), true);
});

test("a LinkedIn posting is the same one whatever tracking is on its link", () => {
  const url = "https://www.linkedin.com/jobs/view/4346542571/?trk=email&refId=abc";
  const list = [job({ status: "closed", url })];
  const again = "https://www.linkedin.com/jobs/view/technical-manager-at-acme-4346542571?trackingId=xyz";
  assert.equal(findFinished(list, { url: again, title: "", text: "" }).id, list[0].id);
  assert.equal(findFinished(list, { url: "https://www.linkedin.com/jobs/view/1/", title: "", text: "" }), null);
});
