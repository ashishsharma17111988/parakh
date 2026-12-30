import { test } from "node:test";
import assert from "node:assert/strict";
import { createFillForm } from "../../../src/background/fill-form.js";
import { looksLikeApplication } from "../../../src/tools/form-rules.js";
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

const open = (id, label) => ({
  id,
  label,
  type: "text",
  options: [],
  required: undefined,
  draft: false,
});
// Each filled value carries its question, so the person can ask to change it.
const VALUES = [
  { label: "Full name", value: "Asha", ai: false, question: open("p0", "Full name") },
  { label: "Why us?", value: "Because.", ai: true, question: open("p1", "Why us?") },
];
const page = {
  readFields: () => {},
  fillFields: () => {},
  showPanel: () => {},
  asksForNewPassword: () => {},
  addEntry: () => {},
};

// A page that answers the three functions the worker injects.
function setup({
  fields = FIELDS,
  server,
  saved,
  blocked = false,
  frames = [],
  newAccount = false,
  takes = ["p0", "p1"],
  choices,
  at = () => "https://careers.example/apply",
  wait = async () => {},
  adds = () => false,
} = {}) {
  const seen = { panels: [], sent: [], alive: 0 };
  const chromeApi = {
    tabs: { query: async () => [{ id: 7 }], get: async () => ({ url: at() }) },
    scripting: {
      executeScript: async ({ target, func, args }) => {
        if (blocked) throw new Error("Cannot access contents of the page.");
        if (func === page.showPanel) seen.panels.push({ tab: target.tabId, ...args[0] });
        if (func === page.readFields) return target.allFrames ? frames : [{ result: fields }];
        if (func === page.fillFields) seen.frame = target.frameIds?.[0] ?? 0;
        if (func === page.asksForNewPassword) return [{ result: newAccount }];
        if (func === page.addEntry) return [{ result: args[1] ? true : adds(args[0]) }];
        if (func === page.fillFields) {
          seen.typed = args[0];
          (seen.calls ??= []).push(args[0]);
          return [{ result: { filled: takes, failed: ["p3"], choices } }];
        }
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
    wait,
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
    values: VALUES,
    open: [open("p2", "Salary"), open("p3", "Phone")],
    blocks: [],
    left: [],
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

test("a server problem still asks every empty question, and says what went wrong", async () => {
  const server = { fillForm: async () => Promise.reject(new Error("The Parakh server is not running.")) };
  const { fillForm, seen } = setup({ server });
  await (
    await fillForm.start()
  ).done;
  const panel = seen.panels.at(-1);
  assert.equal(panel.mode, "done");
  assert.match(panel.note, /not running/);
  assert.deepEqual(
    panel.open.map(({ label }) => label),
    FIELDS.map(({ label }) => label),
  );
});

test("a very long dropdown is cut down for the server, never for the person", async () => {
  const options = Array.from({ length: 2500 }, (_, number) => `Field ${number}`);
  const long = field("p9", "Tell us more ".repeat(40), { type: "textarea" });
  const fields = [field("p0", "Field of study", { type: "select", options }), ...FIELDS.slice(1), long];
  const sent = [];
  const server = { fillForm: async (body) => (sent.push(body.fields), { plan: [], left: ["p0"], note: null }) };
  const { fillForm, seen } = setup({ fields, server });
  await (
    await fillForm.start()
  ).done;
  assert.equal(sent[0][0].options.length, 2000);
  assert.equal(sent[0].at(-1).label.length, 200);
  assert.equal(seen.panels.at(-1).open[0].options.length, 2500);
});

test("two boxes with one name are filled as picked, and neither answer is kept", async () => {
  const fields = [field("p0", "Degree"), field("p1", "Degree")];
  const { fillForm } = setup({ fields });
  const reply = await fillForm.save(7, [
    { id: "p0", label: "Degree", value: "MBA" },
    { id: "p1", label: "Degree", value: "BTech" },
  ]);
  assert.deepEqual(reply.filled, ["p0", "p1"]);
  assert.equal(reply.saved, 0); // one saved answer would be typed into both next time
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

const SIGN_UP = [field("p0", "Email address"), field("p1", "I agree", { type: "checkbox" })];
const WITH_EMAIL = { profile: { resumeText: "Engineer" }, details: { details: { email: "a@b.co" }, answers: {} } };

test("a create-account page gets the saved email, with nothing sent to the server", async () => {
  const { fillForm, seen } = setup({ fields: SIGN_UP, saved: WITH_EMAIL, newAccount: true });
  assert.deepEqual((await fillForm.detect()).data, { found: true, signUp: true });
  await (
    await fillForm.start()
  ).done;
  assert.deepEqual(seen.typed, [{ id: "p0", value: "a@b.co" }]);
  assert.deepEqual(seen.sent, []);
  assert.deepEqual(seen.panels.at(-1), {
    tab: 7,
    mode: "done",
    values: [{ label: "Email address", value: "a@b.co", ai: false }],
    open: [open("p1", "I agree")].map((one) => ({ ...one, type: "checkbox" })),
    left: ["Password"],
  });
});

test("a sign-in page is not offered, and a sign-up with no saved email says where to add it", async () => {
  const signIn = setup({ fields: SIGN_UP, saved: WITH_EMAIL });
  assert.deepEqual((await signIn.fillForm.detect()).data, { found: false, signUp: false });
  const { fillForm, seen } = setup({ fields: SIGN_UP, newAccount: true });
  await (
    await fillForm.start()
  ).done;
  assert.match(seen.panels.at(-1).note, /Your details/);
  assert.equal(seen.typed, undefined);
});

test("only a form that asks who you are counts as an application", async () => {
  const boxes = ["Email", "Phone", "City"].map((label, i) => field(`p${i}`, label));
  assert.equal(looksLikeApplication(boxes), true);
  assert.equal(looksLikeApplication(boxes.slice(0, 2)), false);
  assert.equal(looksLikeApplication([field("a", "From"), field("b", "To"), field("c", "Date")]), false);
  const fresh = { found: true, signUp: false, filled: 0, total: 4, yours: [] };
  assert.deepEqual(await setup().fillForm.detect(), { ok: true, data: fresh });
  assert.deepEqual(await setup({ blocked: true }).fillForm.detect(), {
    ok: true,
    data: { found: false, signUp: false },
  });
});

test("the page's button fills its own tab, and only this extension may ask", async () => {
  const asked = [];
  const fillForm = {
    start: async (tab) => (asked.push(tab), tab ? { ok: true, done: null } : { ok: false, error: "no" }),
    dismiss: async (tab) => (asked.push(`dismiss ${tab}`), { ok: true }),
    detect: async () => ({ ok: true, data: { found: false } }),
    draft: async (tab) => (asked.push(`draft ${tab}`), { ok: true }),
    save: async (tab) => (asked.push(`save ${tab}`), { ok: true }),
  };
  const statusNotice = {
    dismiss: async (tab) => asked.push(`unnotice ${tab}`),
    undo: async (tab) => (asked.push(`undo ${tab}`), { ok: true }),
  };
  const send = (step, sender, answers) =>
    handleMessage({ action: "form", step, answers }, sender, "me", { fillForm, statusNotice });
  assert.deepEqual(await send("fill", { id: "me", tab: { id: 9 } }), { ok: true });
  assert.deepEqual(await send("fill", { id: "me" }), { ok: false, error: "no" });
  await send("fill", { id: "me", tab: { id: 4 }, url: "chrome-extension://me/popup/popup.html" });
  await send("dismiss", { id: "me", tab: { id: 9 } });
  assert.equal((await send("detect", { id: "me" })).data.found, false);
  assert.match((await send("submit", { id: "me" })).error, /needs a step/);
  const tab = { id: "me", tab: { id: 5 } };
  const answers = [{ id: "p1", label: "Why us?", value: "x" }];
  await send("draft", tab, answers);
  await send("save", tab, answers);
  assert.match((await send("save", tab, [{ id: 1 }])).error, /needs a step/);
  assert.match((await send("draft", tab, [{ ...answers[0], points: 7 }])).error, /needs a step/);
  assert.equal((await send("fill", { id: "other" })).ok, false);
  await send("status_undo", tab);
  assert.deepEqual(asked, [9, undefined, undefined, "unnotice 9", "dismiss 9", "draft 5", "save 5", "undo 5"]);
});

const WHY = field("p1", "Why us?", { type: "textarea" });
const SALARY = field("p2", "Expected salary");

test("AI is used only to draft, and the draft stays out of the page", async () => {
  const sent = [];
  const server = {
    fillForm: async (body) => {
      sent.push(body.useAi);
      return body.useAi
        ? { plan: [{ id: "p1", value: "A draft.", by: "draft" }], left: [], asked: ["p1"], note: null }
        : { plan: [], left: ["p1", "p4"], askable: ["p1"], asked: [], note: null };
    },
  };
  const { fillForm, seen } = setup({ server, fields: [WHY, field("p4", "I agree", { type: "checkbox" })] });
  await (
    await fillForm.start()
  ).done;
  assert.equal(seen.panels.at(-1).open[0].draft, true);
  assert.equal(seen.panels.at(-1).open[1].type, "checkbox");
  const shown = seen.panels.length;
  const reply = await fillForm.draft(undefined, [{ id: "p1", label: "Why us?" }]);
  assert.deepEqual(reply, { ok: true, drafts: [{ id: "p1", value: "A draft." }] });
  assert.deepEqual(sent, [false, true]);
  assert.equal(seen.panels.length, shown);
  assert.match((await fillForm.draft(7, [{ id: "p1", label: "Changed" }])).error, /page has changed/);
});

test("a draft that could not be written says why", async () => {
  const server = { fillForm: async () => ({ plan: [], left: ["p1"], asked: [], note: "No key." }) };
  const { fillForm } = setup({ server, fields: [WHY] });
  assert.equal((await fillForm.draft(7, [{ id: "p1", label: "Why us?" }])).error, "No key.");
});

test("Save fills the page, and the next form gets the answer without asking", async () => {
  const sent = [];
  const server = { fillForm: async (body) => (sent.push(body.answers), { plan: [], left: ["p0"], note: null }) };
  const fields = [field("p0", "Expected salary"), field("p9", "Card number")];
  const { fillForm } = setup({ server, fields });
  const reply = await fillForm.save(7, [
    { id: "p0", label: "Expected salary", value: "24" },
    { id: "p9", label: "Card number", value: "4111" },
  ]);
  assert.equal(reply.ok, true);
  assert.equal(reply.saved, 1); // a card number is never kept
  await (
    await fillForm.start()
  ).done;
  assert.deepEqual(sent, [{ "Expected salary": "24" }]);
  assert.match((await fillForm.save(7, [{ id: "p0", label: "Other", value: "x" }])).error, /page has changed/);
});

test("a saved answer beats what the model once said", async () => {
  const sent = [];
  const reply = { plan: [], left: ["p2"], asked: ["p2"], note: null };
  const server = { fillForm: async (body) => (sent.push(body.answers), reply) };
  const { fillForm } = setup({ server, fields: [SALARY] });
  await (
    await fillForm.start()
  ).done;
  await (
    await fillForm.start()
  ).done;
  await fillForm.save(7, [{ id: "p2", label: "Expected salary", value: "24" }]);
  await (
    await fillForm.start()
  ).done;
  assert.deepEqual(sent, [{}, { "Expected salary": "24" }]);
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
  const fields = [WHY];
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

test("a kept resume is attached to the resume box, and the server never hears of it", async () => {
  const fields = [
    { id: "p0", label: "Full name", type: "text" },
    { id: "p1", label: "", type: "file", resume: true },
  ];
  const kept = { name: "cv.pdf", type: "application/pdf", data: "eA==" };
  const saved = { profile: { resumeText: "Engineer" }, resumeFile: kept };
  const sent = [];
  const server = { fillForm: async (body) => (sent.push(body), { plan: [], left: ["p0"], asked: [], note: null }) };
  const { fillForm, seen } = setup({ fields, saved, server });
  await (
    await fillForm.start(7)
  ).done;
  assert.deepEqual(
    sent[0].fields.map(({ id }) => id),
    ["p0"],
  );
  assert.ok(!JSON.stringify(sent).includes(kept.data));
  assert.deepEqual(seen.calls[0], [{ id: "p1", value: "cv.pdf", file: kept }]);
  assert.deepEqual(seen.panels.at(-1).values, [{ label: "Resume", value: "cv.pdf", ai: false }]);
});

test("a field with no label is not listed as a blank name", async () => {
  const fields = [
    { id: "p0", label: "", type: "file" },
    { id: "p1", label: "Resume", type: "file" },
  ];
  const server = { fillForm: async () => ({ plan: [], left: ["p0", "p1"], asked: [], note: null }) };
  const { fillForm, seen } = setup({ fields, server });
  await (
    await fillForm.start(7)
  ).done;
  assert.deepEqual(seen.panels.at(-1).left, ["Resume"]);
});

test("a pair of buttons is left to the person and never sent to the server", async () => {
  const fields = [
    { id: "p0", label: "Full name", type: "text" },
    { id: "p1", label: "Are you allowed to work here?", type: "buttons" },
  ];
  const sent = [];
  const server = { fillForm: async (body) => (sent.push(body), { plan: [], left: [], asked: [], note: null }) };
  const { fillForm, seen } = setup({ fields, server });
  await (
    await fillForm.start(7)
  ).done;
  assert.deepEqual(
    sent[0].fields.map(({ id }) => id),
    ["p0"],
  );
  assert.deepEqual(seen.panels.at(-1).left, ["Are you allowed to work here?"]);
});

test("the button stays off a page with no form to fill", async () => {
  let url = "https://careers.example/apply";
  const fields = [...FIELDS];
  const { fillForm, seen } = setup({ fields, at: () => url });
  await fillForm.watch(7);
  const shown = async () => {
    seen.panels.length = 0;
    await fillForm.onUpdated(7, { status: "complete" });
    return seen.panels.length === 1;
  };
  // A code review page: many boxes and an attachment, none asking who you are.
  const comments = [field("p0", "Add a comment"), field("p1", "Viewed"), field("p2", "Attach files", { type: "file" })];
  url = "https://code.example/pull/1";
  fields.splice(0, 9, ...comments);
  assert.equal(await shown(), false);
  // The same boxes as a later step of the website that was being filled.
  url = "https://careers.example/apply/step-2";
  assert.equal(await shown(), true);
  // An application on another website still gets it.
  url = "https://jobs.example/1";
  fields.splice(0, 9, field("p0", "Name"), field("p1", "Email"), field("p2", "Portfolio"));
  assert.equal(await shown(), true);
  fields.splice(0, 9);
  assert.equal(await shown(), false);
});

test("a resume box alone marks an application", () => {
  const boxes = [field("p0", "Upload", { type: "file", resume: true }), field("p1", "City"), field("p2", "Notes")];
  assert.equal(looksLikeApplication(boxes), true);
  assert.equal(looksLikeApplication(boxes.map((box) => ({ ...box, resume: undefined }))), false);
});

test("the popup is told how much is filled and what only the person can do", async () => {
  const fields = [
    field("p0", "Full name", { filled: true }),
    field("p1", "Resume", { type: "file", resume: true }),
    field("p2", "I consent", { type: "checkbox" }),
    field("p3", "Why us?"),
  ];
  const { data } = await setup({ fields }).fillForm.detect();
  assert.deepEqual([data.filled, data.total, data.yours], [1, 4, ["Resume", "I consent"]]);
});

test("an answer still goes in when the page has renumbered its boxes", async () => {
  const fields = [...FIELDS];
  const { fillForm, seen } = setup({ fields });
  // A box appeared above, so what the panel knows as p1 is now p2.
  fields.splice(0, 9, field("p0", "Full name"), field("p1", "Middle name"), field("p2", "Why us?"));
  const reply = await fillForm.save(7, [{ id: "p1", label: "Why us?", value: "Because." }]);
  assert.deepEqual(seen.typed, [{ id: "p2", value: "Because." }]);
  assert.equal(reply.saved, 1);
});

test("a renumbered box is not guessed when two share its name", async () => {
  const fields = [field("p2", "Years"), field("p3", "Years")];
  const reply = await setup({ fields }).fillForm.save(7, [{ id: "p0", label: "Years", value: "4" }]);
  assert.equal(reply.ok, false);
});

const BOXES = [field("p0", "Full name"), field("p1", "Email"), field("p2", "Why us?")];
const RESUME = field("p3", "Resume", { type: "file", resume: true });

test("a form held in a frame is found and typed into there", async () => {
  const frames = [
    { frameId: 0, result: [] },
    { frameId: 4, result: [...BOXES, RESUME] },
  ];
  const { fillForm, seen } = setup({ fields: [], frames });
  assert.equal((await fillForm.detect()).data.total, 4);
  await (
    await fillForm.start()
  ).done;
  assert.equal(seen.frame, 4);
});

// Greenhouse, as Databricks embeds it, swaps its file box for the file's name.
const APPLICANT = [field("p0", "First name"), field("p1", "Email"), field("p2", "Phone")];

test("a framed form is still filled once its resume box has gone", async () => {
  const frames = [{ frameId: 4, result: [...APPLICANT] }];
  const { fillForm, seen } = setup({ fields: [], frames });
  assert.equal((await fillForm.detect()).data.found, true);
  await (
    await fillForm.start()
  ).done;
  assert.equal(seen.frame, 4);
  assert.ok(seen.typed);
});

test("a framed sign-up box, with no resume to attach, gets nothing typed", async () => {
  const { fillForm, seen } = setup({ fields: [], frames: [{ frameId: 9, result: BOXES }] });
  assert.equal((await fillForm.detect()).data.found, false);
  await (
    await fillForm.start()
  ).done;
  assert.equal(seen.typed, undefined);
});

test("the form is left to settle after the resume, then read again before typing", async () => {
  const resume = field("p0", "Resume", { type: "file", resume: true });
  const fields = [resume, field("p1", "Full name")];
  const kept = { name: "cv.pdf", type: "application/pdf", data: "eA==" };
  const saved = { profile: { resumeText: "Engineer" }, resumeFile: kept };
  const server = {
    fillForm: async ({ fields: asked }) => ({
      plan: [{ id: asked[0].id, value: "Asha", by: "code" }],
      left: [],
      asked: [],
      note: null,
    }),
  };
  let waited = 0;
  // The site reads the file for a while, then draws its boxes afresh.
  const wait = async () => {
    if (++waited === 2) fields.splice(1, 1, field("p2", "Full name"));
  };
  const { fillForm, seen } = setup({ fields, saved, server, wait, takes: ["p0", "p2"] });
  await (
    await fillForm.start(7)
  ).done;
  assert.ok(waited >= 4);
  assert.deepEqual(seen.calls.at(-1), [{ id: "p2", value: "Asha", by: "code" }]);
  assert.equal(seen.panels.at(-1).values.length, 2);
});

test("a site's own dropdown is opened for its options, and tick boxes stay with the person", async () => {
  const fields = [
    field("p0", "Full name"),
    field("p1", "Authorized to work?", { combo: true }),
    field("p2", "City", { combo: true }),
    field("p3", "Do any apply?", { type: "checkboxes", options: ["Yes", "None"] }),
  ];
  const sent = [];
  const server = {
    fillForm: async (body) => (sent.push(body), { plan: [], left: ["p1", "p2"], asked: [], note: null }),
  };
  const choices = { p1: ["Yes", "No"], p2: [] };
  const { fillForm, seen } = setup({ fields, server, takes: [], choices });
  await (
    await fillForm.start(7)
  ).done;
  assert.deepEqual(seen.calls[0], [
    { id: "p1", read: true },
    { id: "p2", read: true },
  ]);
  assert.deepEqual(
    sent[0].fields.map(({ id, type, options }) => [id, type, options]),
    [
      ["p0", "text", []],
      ["p1", "select", ["Yes", "No"]],
      ["p2", "text", []],
    ],
  );
  assert.deepEqual(
    seen.panels.at(-1).open.map(({ id }) => id),
    ["p1", "p2", "p3"],
  );
});

test("a later page of a filled tab counts as a form in the popup too", async () => {
  // My experience on WEX: no name, email or resume box.
  const later = [field("p0", "Job title"), field("p1", "Company"), field("p2", "Location")];
  const fields = [...FIELDS];
  const { fillForm } = setup({ fields });
  await (
    await fillForm.start()
  ).done;
  fields.splice(0, fields.length, ...later);
  assert.equal((await fillForm.detect()).data.found, true);
});

test("a later page with only boxes to tick gets the Fill button and lists them", async () => {
  const consent = [field("p0", "I consent to the terms", { type: "checkbox", required: true })];
  const fields = [...FIELDS];
  const { fillForm, seen } = setup({ fields });
  await (
    await fillForm.start()
  ).done;
  fields.splice(0, fields.length, ...consent);
  const { data } = await fillForm.detect();
  assert.equal(data.found, true);
  assert.deepEqual(data.yours, ["I consent to the terms"]);
  await fillForm.onUpdated(7, { status: "complete" });
  assert.equal(seen.panels.at(-1).mode, "button");

  // One box to type in on its own could be anything, such as a newsletter.
  fields.splice(0, fields.length, field("p0", "Your email"));
  assert.equal((await fillForm.detect()).data.found, false);
});

const COLLEGES = [
  field("p0", "School or University", { held: "MIT", filled: true }),
  field("p1", "Degree", { type: "select", options: ["B.Tech", "M.S."] }),
  field("p2", "Field of study"),
];

test("a college's boxes are filled from its saved entry and never sent to the server", async () => {
  const saved = {
    profile: { resumeText: "Engineer" },
    details: { details: {}, answers: {}, education: [{ school: "MIT", degree: "b.tech" }] },
  };
  const server = { fillForm: async () => assert.fail("nothing is left for the server") };
  const { fillForm, seen } = setup({ fields: COLLEGES, saved, server, takes: ["p1"] });
  await (
    await fillForm.start()
  ).done;
  assert.deepEqual(seen.typed, [{ id: "p1", value: "B.Tech", by: "code" }]);
  const panel = seen.panels.at(-1);
  const [{ question, ...degree }] = panel.values;
  assert.deepEqual(degree, { label: "Degree \u00b7 MIT", value: "B.Tech", ai: false, block: "p0" });
  assert.equal(question.label, "Degree");
  assert.deepEqual(
    panel.open.map(({ label, block }) => [label, block]),
    [["Field of study", "p0"]],
  );
});

test("Save remembers a college's boxes under that college", async () => {
  const sent = [];
  const server = { fillForm: async (body) => (sent.push(body), { plan: [], left: [], note: null }) };
  const { fillForm, seen } = setup({ fields: COLLEGES, server, takes: ["p2"] });
  const reply = await fillForm.save(7, [{ id: "p2", label: "Field of study", value: "Physics" }]);
  assert.equal(reply.saved, 1);
  await (
    await fillForm.start()
  ).done;
  assert.deepEqual(seen.typed, [{ id: "p2", value: "Physics", by: "code" }]);
  assert.deepEqual(sent, []);
});

test("a lone box is offered to the person, ticked on their Save and never remembered", async () => {
  const fields = [field("p0", "I consent", { type: "checkbox", required: true })];
  const sneaky = [{ id: "p0", value: "yes", by: "code", agreed: true }];
  const server = { fillForm: async () => ({ plan: sneaky, left: [], note: null }) };
  const { fillForm, seen } = setup({ fields, server, takes: ["p0"] });
  await (
    await fillForm.start()
  ).done;
  assert.deepEqual(seen.typed, []);
  assert.deepEqual(
    seen.panels.at(-1).open.map(({ id, type }) => [id, type]),
    [["p0", "checkbox"]],
  );
  const reply = await fillForm.save(7, [{ id: "p0", label: "I consent", value: "yes" }]);
  assert.deepEqual(seen.typed, [{ id: "p0", value: "yes", agreed: true }]);
  assert.equal(reply.saved, 0);
});

test("the person swaps the colleges Parakh chose for two empty blocks", async () => {
  const fields = [
    field("p0", "School", { held: "Stanford", filled: true }),
    field("p1", "Degree"),
    field("p2", "School", { held: "MIT", filled: true }),
    field("p3", "Degree"),
  ];
  const education = [
    { school: "Stanford", degree: "MS" },
    { school: "MIT", degree: "BTech" },
  ];
  const saved = { details: { details: {}, answers: {}, education } };
  const { fillForm, seen } = setup({ fields, saved, takes: ["p0", "p1", "p2", "p3"] });
  const reply = await fillForm.swap(7, [
    { id: "p0", label: "School", from: "Stanford", value: "MIT" },
    { id: "p2", label: "School", from: "MIT", value: "Stanford" },
  ]);
  assert.deepEqual(seen.typed.slice(0, 2), [
    { id: "p0", value: "MIT", was: "Stanford" },
    { id: "p1", value: "BTech", was: "MS" },
  ]);
  assert.deepEqual(reply.values.map(({ label, value, block }) => [label, value, block]).slice(2), [
    ["School \u00b7 Stanford", "Stanford", "p2"],
    ["Degree \u00b7 Stanford", "MS", "p2"],
  ]);
  assert.equal((await fillForm.swap(7, [{ id: "p9", label: "Gone", from: "MIT", value: "MIT" }])).ok, false);
  assert.equal((await fillForm.swap(7, [{ id: "p0", label: "School", from: "MIT", value: "Nowhere" }])).ok, false);
});

test("a tick in a job's block is shown with the job and never counted as saved", async () => {
  const fields = [
    field("p0", "Company", { held: "Acme", filled: true }),
    field("p1", "Location"),
    field("p2", "I currently work here", { type: "checkbox" }),
  ];
  const details = { details: {}, answers: {}, experience: [{ company: "Acme" }] };
  const saved = { profile: { resumeText: "Engineer" }, details };
  const { fillForm, seen } = setup({ fields, saved, takes: ["p1", "p2"] });
  await (
    await fillForm.start()
  ).done;
  assert.deepEqual(
    seen.panels.at(-1).open.map(({ id, block }) => [id, block]),
    [
      ["p1", "p0"],
      ["p2", "p0"],
    ],
  );
  const reply = await fillForm.save(7, [
    { id: "p1", label: "Location", value: "Pune" },
    { id: "p2", label: "I currently work here", value: "yes" },
  ]);
  assert.equal(reply.saved, 1);
});

test("the country and state are typed first, from the city, and listed", async () => {
  const fields = [
    field("c", "Country", { type: "select", options: ["United States", "India"], filled: true, preset: true }),
    field("s", "State", { type: "select", options: ["Haryana"] }),
    field("p0", "Full name"),
  ];
  const saved = {
    profile: { resumeText: "Engineer" },
    details: { details: { city: "Gurugram, Haryana, India" }, answers: {} },
  };
  const { fillForm, seen } = setup({ fields, saved, takes: ["c", "s"] });
  await (
    await fillForm.start(7)
  ).done;
  assert.deepEqual(seen.calls.slice(0, 2), [
    [{ id: "c", value: "India", replace: true }],
    [{ id: "s", value: "Haryana" }],
  ]);
  assert.deepEqual(seen.panels.at(-1).values.slice(0, 2), [
    { label: "Country", value: "India", ai: false },
    { label: "State", value: "Haryana", ai: false },
  ]);
});

test("a create-account page puts its consent box to the person", async () => {
  const fields = [
    field("p0", "Email address"),
    field("p1", "I confirm that the company can use this.", { type: "checkbox" }),
  ];
  const saved = { details: { details: { email: "a@b.test" }, answers: {} }, profile: { resumeText: "x" } };
  const { fillForm, seen } = setup({ fields, saved, newAccount: true, takes: ["p0"] });
  await (
    await fillForm.start(7)
  ).done;
  const panel = seen.panels.at(-1);
  assert.deepEqual(
    panel.open.map((one) => [one.id, one.type]),
    [["p1", "checkbox"]],
  );
  assert.deepEqual(panel.left, ["Password"]);
});

test("a step of an apply pop-up counts, though it asks only its own questions", async () => {
  const asks = { id: "p0", label: "Your current annual CTC", type: "text", options: [] };
  assert.equal((await setup({ fields: [asks] }).fillForm.detect()).data.found, false);
  assert.equal((await setup({ fields: [{ ...asks, applying: true }] }).fillForm.detect()).data.found, true);
});

test("a changed value may type over the old one, and only over that", async () => {
  const { fillForm, seen } = setup({ takes: ["p0"] });
  await fillForm.save(7, [{ id: "p0", label: "Full name", value: "Asha Rao", was: "Asha" }]);
  assert.deepEqual(seen.typed, [{ id: "p0", value: "Asha Rao", was: "Asha" }]);
});

test("asks for one more set of boxes for each saved job the form has no room for", async () => {
  const job = (n) => [field(`c${n}`, "Company*", { held: "" }), field(`t${n}`, "Job Title*")];
  const saved = {
    profile: { resumeText: "Engineer" },
    details: {
      details: {},
      answers: {},
      experience: [{ company: "Acme" }, { company: "Globex" }, { company: "Initech" }],
    },
  };
  const fields = job(1);
  let pressed = 0;
  // The second press brings nothing, so there is no third.
  const adds = () => {
    if (++pressed === 1) fields.push(...job(2));
    return true;
  };
  const { fillForm, seen } = setup({ fields, saved, adds, takes: ["c1", "c2"] });
  await (
    await fillForm.start()
  ).done;
  assert.equal(pressed, 2);
  assert.equal(seen.panels.at(-1).saved, "Added 1 more job from your details.");
  assert.deepEqual(
    seen.typed.map(({ value }) => value),
    ["Acme", "Globex"],
  );
});

test("what the person wrote in a box goes with the request to draft it, cut to size", async () => {
  const sent = [];
  const server = {
    fillForm: async (body) => {
      sent.push(body.fields.map(({ points }) => points));
      return { plan: [{ id: "p1", value: "A draft.", by: "draft" }], left: [], asked: ["p1"], note: null };
    },
  };
  const { fillForm } = setup({ server, fields: [WHY] });
  await fillForm.draft(undefined, [{ id: "p1", label: "Why us?", points: ` led 10 people ${"x".repeat(900)}` }]);
  await fillForm.draft(undefined, [{ id: "p1", label: "Why us?", points: "  " }]);
  assert.equal(sent[0][0].length, 800);
  assert.match(sent[0][0], /^led 10 people x/);
  assert.deepEqual(sent[1], [undefined]);
});
