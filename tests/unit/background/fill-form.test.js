import { test } from "node:test";
import assert from "node:assert/strict";
import { createFillForm, looksLikeApplication } from "../../../src/background/fill-form.js";
import { handleMessage } from "../../../src/background/messages.js";
import { memoryStorage } from "../../helpers/memory-storage.js";

const field = (id, label, more = {}) => ({ id, label, type: "text", options: [], filled: false, ...more });
const FIELDS = [field("p0", "Full name"), field("p1", "Why us?"), field("p2", "Salary"), field("p3", "Phone")];
const PLAN = {
  plan: [
    { id: "p0", value: "Asha", by: "code" },
    { id: "p1", value: "Because.", by: "draft" },
    { id: "p3", value: "1", by: "code" },
  ],
  left: ["p2"],
  note: null,
};

const page = { readFields: () => {}, fillFields: () => {}, showPanel: () => {} };

// A page that answers the three functions the worker injects.
function setup({ fields = FIELDS, server, saved, blocked = false } = {}) {
  const seen = { panels: [], sent: [], alive: 0 };
  const chromeApi = {
    tabs: { query: async () => [{ id: 7 }], get: async () => ({ url: "https://careers.example/apply" }) },
    scripting: {
      executeScript: async ({ target, func, args }) => {
        if (blocked) throw new Error("Cannot access contents of the page.");
        if (func === page.showPanel) seen.panels.push({ tab: target.tabId, ...args[0] });
        if (func === page.readFields) return [{ result: fields }];
        if (func === page.fillFields) return [{ result: { filled: ["p0", "p1"], failed: ["p3"] } }];
        return [{}];
      },
    },
  };
  const storage = memoryStorage(
    saved ?? { profile: { resumeText: "Engineer" }, details: { details: { fullName: "Asha" }, answers: {} } },
  );
  const fillForm = createFillForm({
    chromeApi,
    page,
    storage,
    session: memoryStorage(),
    server: server ?? { fillForm: async (body) => (seen.sent.push(body), PLAN) },
    keepAlive: () => {
      seen.alive++;
      return () => seen.alive--;
    },
  });
  return { fillForm, seen };
}

test("fills the page and lists every value typed, marks AI, and says what is left", async () => {
  const { fillForm, seen } = setup();
  const started = await fillForm.start();
  await started.done;
  assert.equal(seen.sent[0].details.fullName, "Asha");
  assert.equal(seen.sent[0].profile.resumeText, "Engineer");
  assert.deepEqual(seen.panels.at(-1), {
    tab: 7,
    mode: "done",
    filled: 2,
    values: [
      { label: "Full name", value: "Asha", ai: false },
      { label: "Why us?", value: "Because.", ai: true },
    ],
    left: ["Salary", "Phone"],
    ask: 0,
    note: null,
  });
  assert.equal(seen.panels[0].mode, "busy");
  assert.equal(seen.alive, 0);
});

test("a second press while filling does nothing", async () => {
  const { fillForm } = setup();
  const [first, second] = await Promise.all([fillForm.start(3), fillForm.start(3)]);
  assert.equal(first.ok, true);
  assert.match(second.error, /already filling/);
  await first.done;
});

test("a full page asks the server nothing", async () => {
  const { fillForm, seen } = setup({ fields: [field("p0", "Name", { filled: true })] });
  await (
    await fillForm.start()
  ).done;
  assert.equal(seen.sent.length, 0);
  assert.match(seen.panels.at(-1).note, /nothing empty/);
});

test("a server problem is shown on the page", async () => {
  const server = { fillForm: async () => Promise.reject(new Error("The Parakh server is not running.")) };
  const { fillForm, seen } = setup({ server });
  await (
    await fillForm.start()
  ).done;
  assert.equal(seen.panels.at(-1).mode, "error");
});

test("says why it cannot start", async () => {
  assert.match((await setup({ saved: {} }).fillForm.start()).error, /resume/);
  assert.match((await setup({ blocked: true }).fillForm.start()).error, /Click the Parakh icon/);
});

test("the next page of a filled tab gets the button, until it is dismissed", async () => {
  const { fillForm, seen } = setup();
  await (
    await fillForm.start(7)
  ).done;
  seen.panels.length = 0;
  await fillForm.onUpdated(7, { status: "loading" });
  await fillForm.onUpdated(8, { status: "complete" });
  await fillForm.onUpdated(7, { status: "complete" });
  assert.deepEqual(seen.panels, [{ tab: 7, mode: "button" }]);
  await fillForm.dismiss(7);
  await fillForm.onUpdated(7, { status: "complete" });
  assert.equal(seen.panels.length, 1);
});

test("only a form that asks who you are counts as an application", async () => {
  const boxes = ["Email", "Phone", "City"].map((label, i) => field(`p${i}`, label));
  assert.equal(looksLikeApplication(boxes), true);
  assert.equal(looksLikeApplication(boxes.slice(0, 2)), false);
  assert.equal(looksLikeApplication([field("a", "From"), field("b", "To"), field("c", "Date")]), false);
  assert.deepEqual(await setup().fillForm.detect(), { ok: true, data: { found: true } });
  assert.deepEqual(await setup({ blocked: true }).fillForm.detect(), { ok: true, data: { found: false } });
});

test("the page's button fills its own tab, and only this extension may ask", async () => {
  const asked = [];
  const fillForm = {
    start: async (tab) => (asked.push(tab), tab ? { ok: true, done: null } : { ok: false, error: "no" }),
    dismiss: async (tab) => (asked.push(`dismiss ${tab}`), { ok: true }),
    detect: async () => ({ ok: true, data: { found: false } }),
  };
  const send = (step, sender) => handleMessage({ action: "form", step }, sender, "me", { fillForm });
  assert.deepEqual(await send("fill", { id: "me", tab: { id: 9 } }), { ok: true });
  assert.deepEqual(await send("fill", { id: "me" }), { ok: false, error: "no" });
  await send("fill", { id: "me", tab: { id: 4 }, url: "chrome-extension://me/popup/popup.html" });
  await send("dismiss", { id: "me", tab: { id: 9 } });
  assert.equal((await send("detect", { id: "me" })).data.found, false);
  assert.match((await send("submit", { id: "me" })).error, /needs a step/);
  await send("ask", { id: "me", tab: { id: 5 } });
  assert.equal((await send("fill", { id: "other" })).ok, false);
  assert.deepEqual(asked, [9, undefined, undefined, "dismiss 9", 5]);
});

test("AI is used only when it is asked for", async () => {
  const sent = [];
  const reply = { plan: [], left: ["p1", "p4"], askable: ["p1"], asked: [], note: null };
  const server = { fillForm: async (body) => (sent.push(body.useAi), reply) };
  const fields = [field("p1", "Why us?", { type: "textarea" }), field("p4", "Notes")];
  const { fillForm, seen } = setup({ server, fields });
  await (
    await fillForm.start()
  ).done;
  assert.equal(seen.panels.at(-1).ask, 1);
  assert.deepEqual(seen.panels.at(-1).left, ["Notes"]);
  await (
    await fillForm.start(7, { useAi: true })
  ).done;
  assert.deepEqual(sent, [false, true]);
});

test("the model is never asked the same question twice", async () => {
  let calls = 0;
  const reply = {
    plan: [{ id: "p1", value: "Because.", by: "draft" }],
    left: ["p4"],
    asked: ["p1", "p4"],
    note: null,
  };
  const server = { fillForm: async () => (calls++, reply) };
  const fields = [field("p1", "Why us?", { type: "textarea" }), field("p4", "Notes")];
  const { fillForm } = setup({ server, fields });
  await (
    await fillForm.start(7, { useAi: true })
  ).done;
  await (
    await fillForm.start(7, { useAi: true })
  ).done;
  assert.equal(calls, 1);
});

test("a failed model run is tried again", async () => {
  let calls = 0;
  const reply = { plan: [], left: ["p1"], asked: [], note: "The model did not answer." };
  const server = { fillForm: async () => (calls++, reply) };
  const { fillForm } = setup({ server, fields: [field("p1", "Why us?", { type: "textarea" })] });
  await (
    await fillForm.start(7, { useAi: true })
  ).done;
  await (
    await fillForm.start(7, { useAi: true })
  ).done;
  assert.equal(calls, 2);
});
