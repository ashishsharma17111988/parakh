import { test } from "node:test";
import assert from "node:assert/strict";
import { createAppliedCheck } from "../../../src/background/applied-check.js";
import { handleMessage } from "../../../src/background/messages.js";
import { APPLICATIONS_KEY, listApplications } from "../../../src/tools/applications.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const job = (id, more = {}) => ({ id, title: `Job ${id}`, company: "Acme", score: 1, savedAt: "2026-01-01", ...more });
const page = {
  showsAppliedButton: () => {},
  showsClosed: () => {},
  showsConfirmation: () => {},
  showPanel: () => {},
};

function setup({ confirmed = true, blocked = false, closed = false, wait = () => new Promise(() => {}) } = {}) {
  const panels = [];
  const asked = []; // what the confirmation check was told
  const filledIn = { closed: false };
  const storage = memoryStorage({
    [APPLICATIONS_KEY]: [job("a", { status: "applying" }), job("b", { status: "applying" })],
  });
  const chromeApi = {
    tabs: { query: async () => [{ id: 7 }], get: async () => ({ url: "https://careers.acme.test/jobs/1#top" }) },
    scripting: {
      executeScript: async ({ func, args }) => {
        if (blocked) throw new Error("Cannot access contents of the page.");
        if (func === page.showPanel) panels.push(args[0]);
        if (func === page.showsConfirmation) asked.push(...args);
        return [{ result: func === page.showsClosed ? closed || filledIn.closed : confirmed }];
      },
    },
  };
  const check = createAppliedCheck({
    chromeApi,
    page,
    storage,
    session: memoryStorage(),
    clock: { now: () => new Date("2026-02-01") },
    wait,
  });
  const status = async (id) => (await listApplications(storage)).find((one) => one.id === id).status;
  return { check, panels, status, filledIn, storage, asked };
}

const loaded = { status: "complete" };

test("a confirmation page in the tab Apply was pressed on marks that job, and Undo takes it back", async () => {
  const { check, panels, status, asked } = setup();
  await check.started("b");
  assert.equal(await check.onUpdated(7, { status: "loading" }), false);
  assert.equal(await check.onUpdated(8, loaded), false);
  assert.deepEqual(asked, []);
  assert.equal(await check.onUpdated(7, loaded), true);
  assert.equal(await status("b"), "applied");
  assert.equal(await status("a"), "applying");
  assert.match(panels[0].note, /Job b at Acme was received/);
  // The notice on finished jobs leaves this one, with its Undo, alone.
  assert.equal(await check.marked(7, "b"), true);
  assert.equal(await check.marked(8, "b"), false);
  assert.equal(await check.marked(7, "a"), false);
  assert.equal((await check.undo(8)).ok, false);
  assert.equal((await check.undo(7)).ok, true);
  assert.equal(await status("b"), "applying");
  assert.deepEqual(
    (await check.pending()).data.jobs.map((one) => one.id),
    ["a"],
  ); // the undone one is not asked again
  assert.deepEqual(asked, ["Job b"]); // "already applied" must name the job
});

test("without a confirmation, or without access, nothing changes and the popup asks", async () => {
  for (const options of [{ confirmed: false }, { blocked: true }]) {
    const { check, status } = setup(options);
    await check.follow(7); // a form filled here belongs to the latest job
    assert.equal(await check.onUpdated(7, loaded), false);
    assert.equal(await status("a"), "applying");
  }
  const { check, status } = setup();
  await check.started("b");
  assert.deepEqual(
    (await check.pending()).data.jobs.map((one) => one.id),
    ["b", "a"],
  );
  await check.answer("b", false);
  assert.deepEqual(
    (await check.pending()).data.jobs.map((one) => one.id),
    ["a"],
  );
  await check.answer("a", true);
  assert.equal(await status("a"), "applied");
  assert.deepEqual(
    (await check.pending()).data.jobs.map((one) => one.id),
    [],
  );
  await check.started("b"); // Apply again, asked again
  assert.deepEqual(
    (await check.pending()).data.jobs.map((one) => one.id),
    ["b"],
  );
});

test("only well formed messages reach the check", async () => {
  const asked = [];
  const appliedCheck = {
    pending: async () => (asked.push("pending"), { ok: true }),
    answer: async (id, yes) => (asked.push(`${id} ${yes}`), { ok: true }),
    undo: async (tab) => (asked.push(`undo ${tab}`), { ok: true }),
  };
  const send = (message, sender = { id: "me" }) => handleMessage(message, sender, "me", { appliedCheck });
  await send({ action: "form", step: "applied_pending" });
  await send({ action: "form", step: "applied_answer", jobId: "a", applied: true });
  assert.equal((await send({ action: "form", step: "applied_answer", jobId: "a", applied: "yes" })).ok, false);
  await send({ action: "form", step: "applied_undo" }, { id: "me", url: "http://x.test/", tab: { id: 3 } });
  assert.deepEqual(asked, ["pending", "a true", "undo 3"]);
});

test("the popup is told about an applied job on the page, and the page is read only when one exists", async () => {
  const posted = { id: "a", title: "Backend Engineer", company: "Acme", url: "https://jobs.test/1" };
  let reads = 0;
  const check = (status, front = { ok: true, data: { url: posted.url, title: "", text: "" } }) =>
    createAppliedCheck({
      chromeApi: {
        tabs: { query: async () => [{ id: 7 }] },
        scripting: { executeScript: async () => [{ result: false }] },
      },
      page,
      storage: memoryStorage({ applications: [{ ...posted, status, appliedAt: "2026-01-02" }] }),
      readPage: async () => (reads++, front),
    }).here();
  assert.deepEqual((await check("saved")).data, { job: null });
  assert.equal(reads, 0);
  assert.deepEqual((await check("applied")).data.job, {
    id: "a",
    closedAt: null,
    closedSeen: false,
    title: posted.title,
    company: "Acme",
    status: "applied",
    appliedAt: "2026-01-02",
  });
  assert.deepEqual((await check("applied", { ok: false })).data, { job: null });
});

test("a watched page saying the job is closed marks it Closed, and Undo restores it", async () => {
  const { check, panels, status } = setup({ closed: true });
  await check.started("b");
  assert.equal(await check.onUpdated(7, loaded), true);
  assert.equal(await status("b"), "closed");
  assert.equal(panels[0].mode, "closed");
  assert.match(panels[0].note, /Job b at Acme no longer accepts applications/);
  await check.undo(7);
  assert.equal(await status("b"), "applying");
  assert.equal(await check.closed(7, "missing"), false);
});

test("a notice filled in after the page loaded is still seen", async () => {
  let waits = 0;
  const { check, status, filledIn } = setup({
    confirmed: false,
    wait: async () => {
      if (++waits === 2) filledIn.closed = true;
    },
  });
  await check.started("b");
  await check.lookAgain(7);
  assert.equal(await status("b"), "closed");
  assert.equal(waits, 2);
  await check.lookAgain(7); // no longer watched
  assert.equal(waits, 3);
});

test("the popup learns how a job was closed, and Undo on its notice reopens it", async () => {
  const { check, status } = setup({ closed: true });
  await check.started("b");
  await check.onUpdated(7, loaded);
  assert.equal((await check.reopen("a")).ok, false);
  const bare = { action: "form", step: "closed_undo" };
  assert.equal((await handleMessage(bare, { id: "me" }, "me", { appliedCheck: check })).ok, false);
  assert.equal((await check.reopen("b")).ok, true);
  assert.equal(await status("b"), "skipped");
});

test("the address the closed notice was seen at is kept, so the popup knows that page again", async () => {
  const { check, storage } = setup({ closed: true });
  await check.started("b");
  await check.onUpdated(7, loaded);
  const closed = (await listApplications(storage)).find((one) => one.id === "b");
  assert.equal(closed.closedUrl, "https://careers.acme.test/jobs/1");
});

test("the site's Applied button marks the tracked posting, and speaks for an untracked one", async () => {
  const url = "https://www.hirist.com/j/manager-1";
  const here = async ({ jobs, button = true, blocked = false }) => {
    const storage = memoryStorage({ [APPLICATIONS_KEY]: jobs });
    const check = createAppliedCheck({
      chromeApi: {
        tabs: { query: async () => [{ id: 7 }] },
        scripting: {
          executeScript: async () => {
            if (blocked) throw new Error("Cannot access contents of the page.");
            return [{ result: button }];
          },
        },
      },
      page,
      storage,
      session: memoryStorage(),
      clock: { now: () => new Date("2026-02-01") },
      readPage: async () => ({ ok: true, data: { url, title: "Manager - NetApp", text: "" } }),
    });
    return { found: (await check.here()).data.job, list: await listApplications(storage) };
  };

  const rated = await here({ jobs: [job("a", { url, status: "skipped", skippedAt: "2026-01-02" })] });
  assert.equal(rated.found.status, "applied");
  assert.equal(rated.found.appliedAt, null);
  assert.equal(rated.found.skippedAt, undefined);
  assert.equal(rated.list[0].status, "applied");

  const untracked = await here({ jobs: [] });
  assert.equal(untracked.found.title, "Manager - NetApp");
  assert.equal(untracked.found.status, "applied");
  assert.deepEqual(untracked.list, []);

  for (const options of [{ button: false }, { blocked: true }]) {
    assert.equal((await here({ jobs: [], ...options })).found, null);
  }
});
